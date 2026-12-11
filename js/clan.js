/* Dopamine (dopamine.sylent.eu): clan.js
   The clan's page, under the clan's emblem, tag, name and motto, in tabs (the address's #hash):

     Overview    the clan's numbers, the standouts, the week's top three, the clan feed (who joined,
                 left, got a third mark, passed a battle count, reached a WN8 bracket or a rank) and
                 the trends (average WN8, win rate and active members, a point a day)
     Members     every member in a table that sorts and searches, with how active each one is
                 (played this week / quiet / inactive 30+ days) and their week
     Scoreboard  the members by Spotted score: everything done in battle, times a WN8 multiplier
     Roster      who has played which tank (tier VI and up), to put line-ups together
     Join        what it takes, and a check: type a nickname, see what's met

   The clan and its members come from Spotted's helper (/clan), the feed, trends and scores from its
   clan log (/clanlog, gathered every few minutes by the helper), the roster from /roster. Everything
   refreshes while the page is open. A member's name opens their stats on Spotted. */

(() => {
  "use strict";

  const CONFIG = window.DOPAMINE ?? {};
  const API = String(CONFIG.api || "").replace(/\/+$/, "");
  const TAG = String(CONFIG.tag || "D4ME");
  const SPOTTED = String(CONFIG.spotted || "https://spotted.sylent.eu/");
  const REFRESH_MS = (Number(CONFIG.refreshMinutes) || 10) * 60000;
  const JOIN = CONFIG.join ?? {};
  const ABOUT = CONFIG.about ?? null;
  const STANDOUT_BATTLES = 1000;   // win rate and damage standouts need at least this many battles
  const WEEK_BATTLES = 20;         // "Hot streak" needs at least this many battles in the week
  const RISING_BATTLES = 5000;     // "Rising star": the best WN8 below this many battles
  const FEED_SHOWN = 12;
  const QUIET_DAYS = 7;
  const INACTIVE_DAYS = 30;
  const PLAYING_MINUTES = 30;      // "Playing now": a battle in this many minutes
  const DAY = 86400;

  const app = document.getElementById("app");
  const updated = document.getElementById("updated");

  // --- Small helpers -----------------------------------------------------------------------------------

  function make(tag, className = "", text = "") {
    const element = document.createElement(tag);
    if (className) element.className = className;
    if (text !== "") element.textContent = text;
    return element;
  }
  const numberFormat = new Intl.NumberFormat();
  const number = (value) => numberFormat.format(Math.round(value));
  const signed = (value) => `${value > 0 ? "+" : value < 0 ? "−" : "±"}${number(Math.abs(value))}`;
  const percent = (value) => `${value.toFixed(2)}%`;
  const per = (total, battles) => (battles ? total / battles : 0);
  const relative = new Intl.RelativeTimeFormat(undefined, { numeric: "auto" });
  function ago(seconds) {
    let value = seconds - Date.now() / 1000;
    for (const [size, unit] of [[60, "second"], [60, "minute"], [24, "hour"], [7, "day"], [4.345, "week"], [12, "month"], [Infinity, "year"]]) {
      if (Math.abs(value) < size) return relative.format(Math.round(value), unit);
      value /= size;
    }
    return "";
  }
  const shortDate = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString(undefined, { day: "numeric", month: "short" });
  const safeImage = (src) => {
    const secure = String(src ?? "").replace(/^http:\/\//, "https://");
    return /^https:\/\/([\w-]+\.)*(wgcdn\.co|worldoftanks\.eu|wargaming\.net)\//.test(secure) ? secure : "";
  };
  const clanColour = (colour) => (/^#[0-9a-f]{6}$/i.test(colour) ? colour : "");
  const tierOf = (tiers, value) => tiers.filter((tier) => value >= tier[0]).at(-1) ?? tiers[0];
  const WIN_TIERS = [[0, "#d9534f"], [46, "#f0883e"], [48, "#e6c84a"], [50, "#7ccf5a"], [52, "#3fb950"], [55, "#4aa8ff"], [60, "#b07cf5"]];
  const winColour = (value) => tierOf(WIN_TIERS, value)[1];
  // As on Spotted.
  const WN8_TIERS = [[0, "#9a9a9a"], [300, "#d9534f"], [450, "#f0883e"], [650, "#e6c84a"], [900, "#7ccf5a"],
    [1200, "#3fb950"], [1600, "#4aa8ff"], [2000, "#b07cf5"], [2450, "#d65cff"]];
  const wn8Colour = (value) => (value == null ? "" : tierOf(WN8_TIERS, value)[1]);
  // The Spotted score's ranks: the same steps as the helper's RANKS (worker/wot.js), each with a colour.
  const RANKS = [[0, "Recruit", "#8a8a8a"], [10000, "Private", "#c49a6c"], [25000, "Corporal", "#4cd964"],
    [50000, "Sergeant", "#818cf8"], [85000, "Lieutenant", "#60a5fa"], [130000, "Captain", "#c084fc"],
    [200000, "Major", "#fb923c"], [300000, "Colonel", "#ef4444"], [500000, "General", "#f5c542"],
    [1000000, "Field Marshal", "#ff5c86"]];
  const rankOf = (score) => tierOf(RANKS, score);
  const ROMAN = ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI"];
  const TYPES = { heavyTank: "Heavy", mediumTank: "Medium", lightTank: "Light", "AT-SPG": "Tank destroyer", SPG: "Artillery" };
  const playerLink = (nickname) => `${SPOTTED}?player=${encodeURIComponent(nickname)}`;
  const nameLink = (nickname, className = "member-name") => {
    const link = make("a", className, nickname);
    link.href = playerLink(nickname);
    link.title = `${nickname} on Spotted`;
    return link;
  };

  // --- Flairs after a name (as on Cheevio): the leader's crown, the developer, and who's on fire ------------

  const DEVELOPERS = { 700794542: "Made Dopamine and Spotted" };   // account id → what they did (Sylentxd)
  const FIRE_PLACES = 3;   // the members with the most battles this week (the clan log's week)

  /** accountId → { place, battles } for the members on fire this week. */
  function onFire() {
    const top = (data.log?.members ?? []).filter((member) => member.week?.battles > 0)
      .sort((a, b) => b.week.battles - a.week.battles).slice(0, FIRE_PLACES);
    return new Map(top.map((member, index) => [member.accountId, { place: index + 1, battles: member.week.battles }]));
  }

  /** The flairs a member has: Leader (the commander), Developer, On fire. */
  function flairs(accountId, fire = onFire()) {
    const member = (data.clan?.members ?? []).find((item) => item.accountId === accountId);
    const list = [];
    if (member?.role === "commander") list.push(["leader", "Leader", "The clan's commander"]);
    if (DEVELOPERS[accountId]) list.push(["developer", "Developer", DEVELOPERS[accountId]]);
    const hot = fire.get(accountId);
    if (hot) list.push(["fire", "On fire", `#${hot.place} in the clan for battles this week: ${number(hot.battles)}`]);
    return list.map(([kind, label, about]) => {
      const flair = make("span", `flair flair--${kind}`, label);
      flair.title = about;
      return flair;
    });
  }

  /** A member's name (to Spotted) with their flairs after it. */
  function nameWithFlairs(member, className = "member-name", fire = onFire()) {
    const box = make("span", "name-flairs");
    box.append(nameLink(member.nickname, className), ...flairs(member.accountId, fire));
    return box;
  }

  async function ask(path, params) {
    let response;
    try {
      response = await fetch(`${API}${path}?${new URLSearchParams(params)}`);
    } catch {
      throw new Error("Couldn't reach the helper. Check your connection and try again.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw Object.assign(new Error(data?.error || "Wargaming didn't answer. Try again in a minute."), { status: response.status });
    return data;
  }

  /** A battle in the last PLAYING_MINUTES: most likely still playing. */
  const playingNow = (member) => member.lastBattle > 0 && Date.now() / 1000 - member.lastBattle < PLAYING_MINUTES * 60;

  /** How active a member is, from their last battle. */
  function activity(member) {
    if (!member.lastBattle) return { id: "inactive", label: "Never played" };
    const days = (Date.now() / 1000 - member.lastBattle) / DAY;
    if (playingNow(member)) return { id: "now", label: "Playing now" };
    if (days < QUIET_DAYS) return { id: "active", label: "Played this week" };
    if (days < INACTIVE_DAYS) return { id: "quiet", label: `Quiet for ${Math.floor(days)} days` };
    return { id: "inactive", label: `Inactive for ${Math.floor(days)} days` };
  }

  // --- The backdrop: one of Spotted's screenshots, never the same twice in a row ----------------------

  (() => {
    const PICTURES = [
      "amx50b", "ares-90c-3", "borat2", "borat3", "borat66", "bz-75", "bzt", "charfutur", "chieftain",
      "coccodrillo", "cs63", "cs632", "e100", "e50m", "elc4", "grille-15-6k-ultrawide-1", "hurrikan-1",
      "hurrikan-2", "leo1", "leo3", "maus2", "prototipo6", "rambo2", "rambo3", "rhm-panzerwagen",
      "rhmpanzerwagen", "sfac1", "strv2", "strv4", "t110e5-2", "taschenratte-comic", "tigerii",
      "wte1002", "wte1003",
    ];
    let last = "";
    try { last = localStorage.getItem("dopamine.background") || ""; } catch { /* fine */ }
    const choices = PICTURES.filter((name) => name !== last);
    const name = choices[Math.floor(Math.random() * choices.length)];
    try { localStorage.setItem("dopamine.background", name); } catch { /* fine */ }
    const src = `${SPOTTED}assets/bg/${name}.webp`;
    const backdrop = document.getElementById("backdrop");
    const image = new Image();
    image.onload = () => {
      backdrop.style.backgroundImage = `url("${src}")`;
      backdrop.classList.add("backdrop--in");
    };
    image.src = src;
  })();

  // --- What's known -------------------------------------------------------------------------------------

  const data = {
    clan: null,        // /clan
    log: null,         // /clanlog (null: not there yet, or the helper doesn't keep one)
    logError: "",
    roster: null,      // /roster, loaded when the Roster tab is first opened
    rosterError: "",
  };
  const logged = () => new Map((data.log?.members ?? []).map((member) => [member.accountId, member]));

  // --- The clan's header and the tabs -------------------------------------------------------------------

  function makeHero(clan) {
    const hero = make("header", "hero");
    // Our own logo (assets/logo.webp), sharper than the emblem Wargaming gives. Through the holidays
    // (all of December up to and including 7 January) it wears a Santa hat; on 8 January it's back.
    const now = new Date();
    const christmas = now.getMonth() === 11 || (now.getMonth() === 0 && now.getDate() < 8);
    const image = make("img", christmas ? "hero-emblem hero-emblem--xmas" : "hero-emblem");
    image.src = christmas ? "assets/logo-xmas.webp" : "assets/logo.webp";
    image.width = christmas ? 594 : 324;
    image.height = christmas ? 600 : 480;
    image.alt = "";
    hero.appendChild(image);
    // [D4ME]: the brackets in the page's own colour, the tag in the clan's.
    const tag = make("p", "hero-tag");
    const letters = make("span", "hero-tag-letters", clan.tag);
    if (clanColour(clan.color)) letters.style.color = clanColour(clan.color);
    tag.append(make("span", "hero-tag-bracket", "["), letters, make("span", "hero-tag-bracket", "]"));
    const name = make("h1", "hero-name", clan.name);
    if (christmas) {
      // Each letter a fairy light in the logo's bulb colours, twinkling out of step, over a strand of
      // bulbs. aria-label keeps the name readable as one word for screen readers.
      name.classList.add("hero-name--xmas");
      name.setAttribute("aria-label", clan.name);
      name.textContent = "";
      [...clan.name].forEach((letter, i) => {
        const bulb = make("span", `xmas-letter xmas-${i % 4}`, letter);
        bulb.setAttribute("aria-hidden", "true");
        bulb.style.animationDelay = `${-((i * 0.77) % 2.4).toFixed(2)}s`;
        name.appendChild(bulb);
      });
    }
    hero.append(tag, name);
    if (christmas) {
      const strand = make("div", "xmas-strand");
      strand.setAttribute("aria-hidden", "true");
      for (let i = 0; i < 14; i++) {
        const bulb = make("span", `xmas-bulb xmas-${i % 4}`);
        bulb.style.animationDelay = `${-((i * 0.53) % 2.4).toFixed(2)}s`;
        strand.appendChild(bulb);
      }
      hero.appendChild(strand);
    }
    if (clan.motto) hero.appendChild(make("p", "hero-motto", clan.motto));
    const bits = [`${number(clan.count)} member${clan.count === 1 ? "" : "s"}`, "EU server"];
    if (clan.leader) bits.push(`led by ${clan.leader}`);
    if (clan.created) bits.push(`since ${new Date(clan.created * 1000).getFullYear()}`);
    hero.appendChild(make("p", "hero-meta", bits.join(" · ")));
    return hero;
  }

  const TABS = [
    ["overview", "Overview"],
    ["members", "Members"],
    ["scoreboard", "Scoreboard"],
    ["roster", "Roster"],
    ["join", "Join"],
  ];
  const panels = {};   // id → { element, draw() }
  let tabBar = null;
  const currentTab = () => {
    const id = location.hash.slice(1).split("?")[0];
    return TABS.some(([tab]) => tab === id) ? id : "overview";
  };

  // A tab's filters ride in the hash after its id ("#members?sort=wn8&q=kat", "#roster?tier=8"), so a view
  // can be bookmarked, shared or gone back to. Defaults are left out. A bare "#members" (the tab links)
  // keeps the filters as they are; with a "?" the hash says everything, and what it leaves out is the default.
  const hashParams = () => (location.hash.includes("?") ? new URLSearchParams(location.hash.split("?")[1]) : null);
  function writeHash(tab, params) {
    if (currentTab() !== tab) return;
    const query = new URLSearchParams(Object.entries(params).filter(([, value]) => value !== "")).toString();
    const hash = `#${tab}${query ? `?${query}` : ""}`;
    if (location.hash !== hash) window.history.replaceState(null, "", hash);
  }

  function makeTabs() {
    const bar = make("nav", "tabs");
    bar.setAttribute("aria-label", "The clan's pages");
    for (const [id, label] of TABS) {
      const link = make("a", id === "join" ? "tab tab--join" : "tab", label);
      link.href = `#${id}`;
      link.dataset.tab = id;
      bar.appendChild(link);
    }
    return bar;
  }

  function showTab() {
    const id = currentTab();
    for (const link of tabBar.querySelectorAll(".tab")) {
      const on = link.dataset.tab === id;
      link.classList.toggle("tab--on", on);
      if (on) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    }
    for (const [tab, panel] of Object.entries(panels)) panel.element.hidden = tab !== id;
    const params = hashParams();
    if (params) panels[id].read?.(params);
    panels[id].draw();
    if (id === "roster" && !data.roster && !data.rosterError) loadRoster();
  }
  window.addEventListener("hashchange", () => { if (tabBar) showTab(); });

  // --- Overview -----------------------------------------------------------------------------------------

  function makeStats(members) {
    const sum = (key) => members.reduce((total, member) => total + member[key], 0);
    const battles = sum("battles");
    const rated = members.filter((member) => member.rating);
    const active = members.filter((member) => ["now", "active"].includes(activity(member).id)).length;
    const winRate = per(sum("wins"), battles) * 100;
    const scored = (data.log?.members ?? []).filter((member) => member.wn8 != null);
    const box = make("section", "stats");
    const tile = (value, label, { colour, note } = {}) => {
      const item = make("div", "stat");
      const big = make("span", "stat-value", value);
      if (colour) big.style.color = colour;
      item.append(big, make("span", "stat-label", label));
      if (note) item.title = note;
      return item;
    };
    const avgWn8 = scored.length ? scored.reduce((total, member) => total + member.wn8, 0) / scored.length : null;
    box.append(
      tile(number(members.length), "Members"),
      tile(percent(winRate), "Win rate", { colour: winColour(winRate), note: "Over all the members' battles together" }),
      avgWn8 == null
        ? tile(number(per(sum("damage"), battles)), "Avg. damage", { note: "Over all the members' battles together" })
        : tile(number(avgWn8), "Avg. WN8", { colour: wn8Colour(avgWn8), note: `The members' average WN8 (${scored.length} counted so far)` }),
      tile(number(per(rated.reduce((total, member) => total + member.rating, 0), rated.length)), "Avg. personal rating", { note: "Wargaming's personal rating, the members' average" }),
      tile(number(battles), "Battles together"),
      tile(`${active} / ${members.length}`, "Played this week", { note: "Members with a battle in the last 7 days" }),
    );
    return box;
  }

  /**
   * The best at each thing: a card each, the name leading to Spotted. Each member stands out once: when
   * the best at something already has a card, the next best gets this one, so more of the clan shows.
   * The clan log's numbers (WN8, marks, Ace Tankers, the week) add their own cards once it has them.
   */
  function makeStandouts(clanMembers) {
    const extra = logged();
    const members = clanMembers.map((member) => ({ ...member, ...extra.get(member.accountId), nickname: member.nickname }));
    const seasoned = (member) => member.battles >= STANDOUT_BATTLES;
    const days = (seconds) => Math.floor((Date.now() / 1000 - seconds) / DAY);
    // [label, who counts, how good (higher is better), what to show]; the order is the order they're handed out.
    const CARDS = [
      ["Grinder of the week", (m) => m.week?.battles > 0, (m) => m.week.battles, (m) => `${number(m.week.battles)} battles this week`],
      ["Hot streak", (m) => m.week?.battles >= WEEK_BATTLES, (m) => m.week.wins / m.week.battles,
        (m) => `${percent((m.week.wins / m.week.battles) * 100)} won this week (${number(m.week.battles)} battles)`],
      ["Most improved", (m) => m.week?.wn8 > 0, (m) => m.week.wn8, (m) => `WN8 ${signed(m.week.wn8)} this week`],
      ["Top score", (m) => m.score != null, (m) => m.score, (m) => `${number(m.score)} · ${rankOf(m.score)[1]}`],
      ["Best WN8", (m) => m.wn8 != null && seasoned(m), (m) => m.wn8, (m) => `${number(m.wn8)} WN8`],
      ["Rising star", (m) => m.wn8 != null && m.battles >= 300 && m.battles < RISING_BATTLES, (m) => m.wn8,
        (m) => `${number(m.wn8)} WN8 in ${number(m.battles)} battles`],
      ["Best win rate", seasoned, (m) => per(m.wins, m.battles), (m) => percent(per(m.wins, m.battles) * 100)],
      ["Best damage", seasoned, (m) => per(m.damage, m.battles), (m) => `${number(per(m.damage, m.battles))} a battle`],
      ["Mark hunter", (m) => m.marks?.[2] > 0, (m) => m.marks[2] * 1000 + m.marks[1], (m) => `${number(m.marks[2])} three-mark tank${m.marks[2] === 1 ? "" : "s"}`],
      ["Ace collector", (m) => m.aces > 0, (m) => m.aces, (m) => `${number(m.aces)} Ace Tanker badges`],
      ["Highest rating", (m) => m.rating > 0, (m) => m.rating, (m) => `${number(m.rating)} PR`],
      ["Most battles", (m) => m.battles > 0, (m) => m.battles, (m) => `${number(m.battles)} battles`],
      ["Clan veteran", (m) => m.joined > 0, (m) => -m.joined, (m) => `In the clan ${number(days(m.joined))} days`],
      ["Just played", (m) => m.lastBattle > 0, (m) => m.lastBattle, (m) => `Last battle ${ago(m.lastBattle)}`],
      ["Newest member", (m) => m.joined > 0, (m) => m.joined, (m) => `Joined ${days(m.joined) ? ago(m.joined) : "today"}: welcome!`],
      ["Survivor", (m) => seasoned(m) && m.survived > 0, (m) => m.survived / m.battles, (m) => `Survives ${percent((m.survived / m.battles) * 100)} of battles`],
    ];
    const MAX_CARDS = 12;   // three rows of four
    const used = new Set();
    const picks = [];
    for (const [label, counts, score, show] of CARDS) {
      if (picks.length >= MAX_CARDS) break;
      const ranked = members.filter(counts).sort((a, b) => score(b) - score(a));
      const member = ranked.find((candidate) => !used.has(candidate.accountId));
      if (!member) continue;
      used.add(member.accountId);
      const best = ranked[0];
      picks.push({ label, member, value: show(member), note: best !== member ? `${best.nickname} is first here too, but already stands out` : "" });
    }

    const section = make("section", "section");
    section.appendChild(make("h2", "section-title", "Standouts"));
    const list = make("ul", "standouts");
    const fire = onFire();
    for (const { label, member, value, note } of picks) {
      const item = make("li", "standout");
      if (note) item.title = note;
      item.append(make("span", "standout-label", label), nameWithFlairs(member, "standout-name", fire), make("span", "standout-value", value));
      list.appendChild(item);
    }
    section.append(list, make("p", "section-note",
      `One card each: when the best at something already has a card, it goes to the next best. WN8, win rate and damage among members with ${number(STANDOUT_BATTLES)}+ battles.`));
    return section;
  }

  // --- Playing now: who's had a battle in the last PLAYING_MINUTES -----------------------------------------
  // Wargaming only knows a battle once it's over, and the clan's numbers are up to 10 minutes old, so
  // someone in their first battle shows up a little late.

  function makePlaying(members) {
    const section = make("section", "section");
    section.appendChild(make("h2", "section-title", "Playing now"));
    const playing = members.filter(playingNow).sort((a, b) => b.lastBattle - a.lastBattle);
    if (!playing.length) {
      const last = members.filter((member) => member.lastBattle > 0).sort((a, b) => b.lastBattle - a.lastBattle)[0];
      const note = make("p", "panel-note", "Nobody's in battle right now.");
      if (last) note.append(" Last one in: ", nameLink(last.nickname), `, ${ago(last.lastBattle)}.`);
      section.appendChild(note);
      return section;
    }
    const list = make("ul", "playing");
    const fire = onFire();
    for (const member of playing) {
      const item = make("li", "playing-member");
      const dot = make("span", "playing-dot");
      dot.setAttribute("aria-hidden", "true");
      item.append(dot, nameWithFlairs(member, "playing-name", fire), make("span", "playing-when", `last battle ${ago(member.lastBattle)}`));
      list.appendChild(item);
    }
    section.append(list, make("p", "section-note",
      `Members with a battle in the last ${PLAYING_MINUTES} minutes. Wargaming adds a battle once it's over, so it runs a few minutes behind. Jump in and ask for a platoon!`));
    return section;
  }

  // --- Member of the week: the best battles over the clan log's week ---------------------------------------

  /** The week's best: [{ member, week, points }], best first ([] without the week's damage, kills and spots). */
  function bestOfWeek() {
    return (data.log?.members ?? []).filter((member) => member.week?.battles >= WEEK_BATTLES && member.week.damage != null)
      .map((member) => ({ member, week: member.week, points: dayPoints(member.week) }))
      .sort((a, b) => b.points - a.points);
  }

  function makeMemberOfWeek() {
    if (!data.log) return null;
    const ranked = bestOfWeek();
    const section = make("section", "section");
    section.appendChild(make("h2", "section-title", "Member of the week"));
    const card = make("div", `mvp mvp--week${ranked.length ? "" : " mvp--empty"}`);
    const badge = make("span", "mvp-badge", "★");
    badge.setAttribute("aria-hidden", "true");
    const body = make("div", "mvp-body");
    if (!ranked.length) {
      body.append(make("span", "mvp-name", "Up for grabs"),
        make("span", "mvp-line", `No one has played ${WEEK_BATTLES} battles this week yet. The best week takes it.`));
      card.append(badge, body);
      section.appendChild(card);
      return section;
    }
    const [{ member, week, points }, ...rest] = ranked;
    const line = [
      `${number(week.battles)} battles`,
      `${percent((week.wins / week.battles) * 100)} won`,
      `${number(week.damage / week.battles)} damage`,
      `${(week.frags / week.battles).toFixed(1)} kills`,
      `${(week.spotted / week.battles).toFixed(1)} spots a battle`,
    ].join(" · ");
    body.append(nameWithFlairs(member, "mvp-name"), make("span", "mvp-line", line));
    if (rest.length) {
      const runners = make("span", "mvp-runners", "Next: ");
      rest.slice(0, MVP_RUNNERS_UP).forEach(({ member: other, points: theirs }, index) => {
        if (index) runners.append(", ");
        runners.append(nameLink(other.nickname, "mvp-runner"), ` (${theirs.toFixed(1)})`);
      });
      body.appendChild(runners);
    }
    const score = make("div", "mvp-score");
    score.append(make("strong", "", points.toFixed(1)), make("span", "", "points a battle"));
    card.append(badge, body, score);
    section.append(card, make("p", "section-note",
      `The best battles since ${shortDate(data.log.since)}, with ${WEEK_BATTLES}+ battles. Points as for the MVP of the day.`));
    return section;
  }

  // --- MVP of the day: the best battles today (or yesterday, until someone has played enough today) -------
  // Points a battle, by the Spotted score's own rules (without the point for playing): a win 2, every 500
  // damage 1, a kill 2, a tank spotted 1. Days run from midnight UTC (the clan log's daily snapshot).
  const MVP_BATTLES = 3;   // at least this many battles that day
  const MVP_RUNNERS_UP = 2;
  const dayPoints = (day) => (day.wins * 2 + day.damage / 500 + day.frags * 2 + day.spotted) / day.battles;

  /** The day's best: [{ member, day, points }], best first; [] when nobody played enough. */
  function bestOfDay(key) {
    return (data.log?.members ?? []).filter((member) => member[key]?.battles >= MVP_BATTLES)
      .map((member) => ({ member, day: member[key], points: dayPoints(member[key]) }))
      .sort((a, b) => b.points - a.points);
  }

  function makeMvp() {
    let key = "today";
    let ranked = bestOfDay(key);
    if (!ranked.length) { key = "yesterday"; ranked = bestOfDay(key); }
    if (!data.log) return null;   // no clan log: nothing to go on
    const section = make("section", "section");
    section.appendChild(make("h2", "section-title", key === "today" || !ranked.length ? "MVP of the day" : "Yesterday's MVP"));
    if (!ranked.length) {
      // Nobody has played enough yet today (and there's no yesterday): an empty card that says what it takes.
      const empty = make("div", "mvp mvp--empty");
      const badge = make("span", "mvp-badge", "MVP");
      badge.setAttribute("aria-hidden", "true");
      const body = make("div", "mvp-body");
      body.append(make("span", "mvp-name", "Up for grabs"),
        make("span", "mvp-line", `No one has played ${MVP_BATTLES} battles yet today. The best battles of the day take it.`));
      empty.append(badge, body);
      section.appendChild(empty);
      return section;
    }
    const [{ member, day, points }, ...rest] = ranked;
    const card = make("div", "mvp");
    const badge = make("span", "mvp-badge", "MVP");
    badge.setAttribute("aria-hidden", "true");
    const body = make("div", "mvp-body");
    const line = [
      `${number(day.battles)} battles`,
      `${percent((day.wins / day.battles) * 100)} won`,
      `${number(day.damage / day.battles)} damage`,
      `${(day.frags / day.battles).toFixed(1)} kills`,
      `${(day.spotted / day.battles).toFixed(1)} spots a battle`,
    ].join(" · ");
    body.append(nameWithFlairs(member, "mvp-name"), make("span", "mvp-line", line));
    if (rest.length) {
      const runners = make("span", "mvp-runners", "Next: ");
      rest.slice(0, MVP_RUNNERS_UP).forEach(({ member: other, points: theirs }, index) => {
        if (index) runners.append(", ");
        runners.append(nameLink(other.nickname, "mvp-runner"), ` (${theirs.toFixed(1)})`);
      });
      body.appendChild(runners);
    }
    const score = make("div", "mvp-score");
    score.append(make("strong", "", points.toFixed(1)), make("span", "", "points a battle"));
    card.append(badge, body, score);
    // When the day starts, in the visitor's own time (midnight UTC).
    const start = new Date(`${data.log.today}T00:00:00Z`);
    if (key === "yesterday") start.setUTCDate(start.getUTCDate() - 1);
    const from = start.toLocaleString([], key === "today" ? { hour: "2-digit", minute: "2-digit" } : { weekday: "long", hour: "2-digit", minute: "2-digit" });
    section.append(card, make("p", "section-note",
      `The best battles ${key === "today" ? `since ${from}` : `of the day from ${from}`}, with ${MVP_BATTLES}+ battles. Points a battle: a win 2, every 500 damage 1, a kill 2, a tank spotted 1.`));
    return section;
  }

  /** The three who gained the most score this week. */
  function makePodium() {
    const section = make("section", "section");
    section.appendChild(make("h2", "section-title", "Top 3 this week"));
    const log = data.log;
    const top = (log?.members ?? []).filter((member) => member.week?.score > 0)
      .sort((a, b) => b.week.score - a.week.score).slice(0, 3);
    if (!top.length) {
      section.appendChild(make("p", "panel-note", !log ? logMissing() : "The first weekly numbers come in after a day: the clan log keeps a snapshot a day."));
      return section;
    }
    const podium = make("ol", "podium");
    top.forEach((member, index) => {
      const item = make("li", `podium-place podium-place--${index + 1}`);
      const rank = rankOf(member.score ?? 0);
      const rankName = make("span", "rank-pill", rank[1]);
      rankName.style.setProperty("--rank", rank[2]);
      item.append(make("span", "podium-number", `${index + 1}`), nameWithFlairs(member, "podium-name"), rankName,
        make("strong", "podium-gain", `${signed(member.week.score)} score`),
        make("span", "podium-line", `${number(member.week.battles)} battles${member.week.wn8 ? ` · WN8 ${signed(member.week.wn8)}` : ""}`));
      podium.appendChild(item);
    });
    section.append(podium, make("p", "section-note", `Score gained since ${shortDate(log.since)}. See the Scoreboard for everyone.`));
    return section;
  }

  // The feed: one line per thing that happened, newest first.
  const FEED_TEXT = {
    joined: (e) => [nameLink(e.name), " joined the clan"],
    left: (e) => [make("strong", "", e.name), " left the clan"],
    renamed: (e) => [make("strong", "", e.before), " is now ", nameLink(e.name)],
    battles: (e) => [nameLink(e.name), ` passed ${number(e.value)} battles`],
    mark: (e) => [nameLink(e.name), " got a third mark on the ", make("strong", "", `${ROMAN[e.tier] ?? ""} ${e.tank}`.trim())],
    wn8: (e) => [nameLink(e.name), ` reached ${e.label} WN8 (${number(e.value)})`],
    rank: (e) => [nameLink(e.name), " made ", make("strong", "", e.rank)],
  };
  function makeFeed() {
    const section = make("section", "section");
    section.appendChild(make("h2", "section-title", "Clan feed"));
    const feed = (data.log?.feed ?? []).filter((event) => FEED_TEXT[event.type]);
    if (!feed.length) {
      section.appendChild(make("p", "panel-note", !data.log ? logMissing()
        : "Nothing yet. Who joins and leaves, new third marks, battle milestones, better WN8 and new ranks show up here as they happen."));
      return section;
    }
    const list = make("ul", "feed");
    const rows = feed.map((event) => {
      const item = make("li", `feed-item feed-item--${event.type}`);
      const text = make("span", "feed-text");
      text.append(...FEED_TEXT[event.type](event));
      const when = make("time", "feed-when", ago(event.at));
      when.dateTime = new Date(event.at * 1000).toISOString();
      when.title = new Date(event.at * 1000).toLocaleString();
      item.append(make("span", "feed-dot"), text, when);
      return item;
    });
    list.append(...rows.slice(0, FEED_SHOWN));
    section.appendChild(list);
    if (rows.length > FEED_SHOWN) {
      const more = make("button", "button button--quiet", `Show all ${number(rows.length)}`);
      more.type = "button";
      more.addEventListener("click", () => { list.append(...rows.slice(FEED_SHOWN)); more.remove(); });
      section.appendChild(more);
    }
    return section;
  }

  /** The trends: a small chart each for average WN8, win rate and active members, a point a day. */
  function makeTrends() {
    const section = make("section", "section");
    section.appendChild(make("h2", "section-title", "Trends"));
    const history = data.log?.history ?? [];
    if (history.length < 2) {
      section.appendChild(make("p", "panel-note", !data.log ? logMissing()
        : "The clan log keeps a point a day: the trends draw from the second day on."));
      return section;
    }
    const grid = make("div", "trends");
    grid.append(
      lineChart("Average WN8", history.map((point) => ({ d: point.d, v: point.wn8 })), number),
      lineChart("Win rate", history.map((point) => ({ d: point.d, v: point.wr })), (v) => `${v.toFixed(2)}%`),
      lineChart("Played this week", history.map((point) => ({ d: point.d, v: point.active })), (v) => `${number(v)} members`),
    );
    section.appendChild(grid);
    return section;
  }

  /** One line over days: the latest value big, the line under it, a crosshair and the day's value on hover. */
  function lineChart(title, all, format) {
    const points = all.filter((point) => point.v != null);
    const card = make("figure", "trend");
    const head = make("figcaption", "trend-head");
    const latest = points.at(-1);
    const first = points[0];
    const change = latest && first ? latest.v - first.v : 0;
    head.append(make("span", "trend-title", title), make("span", "trend-value", latest ? format(latest.v) : "–"));
    const changeText = make("span", `trend-change${change > 0 ? " trend-change--up" : change < 0 ? " trend-change--down" : ""}`,
      `${change > 0 ? "▲" : change < 0 ? "▼" : "="} ${format(Math.abs(change)).replace(/ members$/, "")} since ${shortDate(first?.d ?? "")}`);
    head.appendChild(changeText);
    card.appendChild(head);
    if (points.length < 2) { card.appendChild(make("p", "panel-note", "Not enough days yet.")); return card; }

    const W = 600;
    const H = 120;
    const PAD = 8;
    const values = points.map((point) => point.v);
    let low = Math.min(...values);
    let high = Math.max(...values);
    if (high - low < 1e-9) { low -= 1; high += 1; }
    const span = high - low;
    low -= span * 0.12;
    high += span * 0.12;
    const x = (index) => (index / (points.length - 1)) * W;
    const y = (value) => PAD + (1 - (value - low) / (high - low)) * (H - PAD * 2);
    const path = points.map((point, index) => `${index ? "L" : "M"}${x(index).toFixed(1)},${y(point.v).toFixed(1)}`).join("");
    const plot = make("div", "trend-plot");
    plot.innerHTML = `<svg viewBox="0 0 ${W} ${H}" preserveAspectRatio="none" aria-hidden="true">
      <line class="trend-grid" x1="0" x2="${W}" y1="${H / 2}" y2="${H / 2}" vector-effect="non-scaling-stroke"/>
      <path class="trend-area" d="${path}L${W},${H}L0,${H}Z"/>
      <path class="trend-line" d="${path}" vector-effect="non-scaling-stroke"/></svg>`;
    const cross = make("span", "trend-cross");
    const dot = make("span", "trend-dot");
    const tip = make("span", "trend-tip");
    plot.append(cross, dot, tip);
    const axis = make("div", "trend-axis");
    axis.append(make("span", "", shortDate(first.d)), make("span", "", shortDate(latest.d)));
    card.append(plot, axis);

    // The hover layer: the nearest day to the pointer (or the keyboard: ← →).
    const show = (index) => {
      const point = points[index];
      const left = `${(x(index) / W) * 100}%`;
      const top = `${(y(point.v) / H) * 100}%`;
      cross.style.left = dot.style.left = left;
      dot.style.top = top;
      tip.textContent = `${shortDate(point.d)} · ${format(point.v)}`;
      tip.style.left = left;
      tip.classList.toggle("trend-tip--left", index > points.length / 2);
      plot.classList.add("trend-plot--hover");
    };
    const hide = () => plot.classList.remove("trend-plot--hover");
    const nearest = (event) => {
      const box = plot.getBoundingClientRect();
      return Math.round(Math.min(1, Math.max(0, (event.clientX - box.left) / box.width)) * (points.length - 1));
    };
    plot.addEventListener("pointermove", (event) => show(nearest(event)));
    plot.addEventListener("pointerleave", hide);
    plot.tabIndex = 0;
    plot.setAttribute("role", "img");
    plot.setAttribute("aria-label", `${title}: ${points.map((point) => `${shortDate(point.d)} ${format(point.v)}`).join(", ")}`);
    let focused = points.length - 1;
    plot.addEventListener("focus", () => show(focused));
    plot.addEventListener("blur", hide);
    plot.addEventListener("keydown", (event) => {
      if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
      event.preventDefault();
      focused = Math.min(points.length - 1, Math.max(0, focused + (event.key === "ArrowRight" ? 1 : -1)));
      show(focused);
    });
    return card;
  }

  function logMissing() {
    return data.logError || "The clan log isn't running yet: the feed, trends and scores start once Spotted's helper keeps one.";
  }

  // --- About us (js/config.js) ------------------------------------------------------------------------------

  const regionNames = (() => { try { return new Intl.DisplayNames(["en"], { type: "region" }); } catch { return null; } })();

  /** Schedule, languages and where we're from: a few facts side by side. */
  function makeFacts() {
    const facts = make("div", "about-facts");
    const fact = (label, ...content) => {
      const item = make("div", "about-fact");
      const value = make("div", "about-fact-value");
      value.append(...content);
      item.append(make("span", "about-fact-label", label), value);
      facts.appendChild(item);
    };
    if (ABOUT.schedule || ABOUT.days) {
      fact("We usually play", make("strong", "", ABOUT.schedule ?? ""), ABOUT.days ? make("span", "about-fact-note", ABOUT.days) : "");
    }
    if (ABOUT.languages?.length) {
      const list = make("span", "about-languages");
      for (const language of ABOUT.languages) list.appendChild(make("span", "about-language", language));
      fact("We speak", list);
    }
    const codes = (ABOUT.countries ?? []).filter((code) => /^[a-z]{2}$/.test(code));
    if (codes.length) {
      const flags = make("span", "about-flags");
      for (const code of codes) {
        const flag = make("img", "about-flag");
        flag.src = `https://flagcdn.com/w40/${code}.png`;
        flag.alt = regionNames?.of(code.toUpperCase()) ?? code.toUpperCase();
        flag.title = flag.alt;
        flag.loading = "lazy";
        flags.appendChild(flag);
      }
      fact(`Players from ${codes.length} countries`, flags);
    }
    return facts;
  }

  // The points' icons: our own line drawings (24 × 24, in the accent colour).
  const ABOUT_ICONS = {
    globe: '<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>',
    smile: '<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c.9 1.3 2.1 2 3.5 2s2.6-.7 3.5-2"/><path d="M9 9.5h.01M15 9.5h.01" stroke-width="2.6"/>',
    coins: '<ellipse cx="12" cy="6.5" rx="7" ry="3"/><path d="M5 6.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/><path d="M5 11.5v5c0 1.7 3.1 3 7 3s7-1.3 7-3v-5"/>',
    medal: '<path d="M8 3l4 6 4-6"/><circle cx="12" cy="15" r="6"/>'
      + '<path d="M12 11.8l1 2 2.2.3-1.6 1.5.4 2.2-2-1-2 1 .4-2.2-1.6-1.5 2.2-.3z" fill="currentColor" stroke="none"/>',
    shield: '<path d="M12 3l7 3v5c0 4.5-3 8.3-7 10-4-1.7-7-5.5-7-10V6z"/><path d="M8.8 12.2l2.2 2.2 4.4-4.6"/>',
    chat: '<path d="M4 5h16v10H9l-4 4v-4H4z"/><path d="M8.5 10h.01M12 10h.01M15.5 10h.01" stroke-width="2.6"/>',
  };
  function aboutIcon(name) {
    const box = make("span", "about-icon");
    const drawing = ABOUT_ICONS[name];
    if (drawing) {
      box.innerHTML = `<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" fill="none" stroke="currentColor"
        stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${drawing}</svg>`;   // our own drawings
    } else box.textContent = String(name ?? "");   // a symbol of its own (from the config)
    return box;
  }

  /** Text with **highlighted** words: the words between double stars come out highlighted. */
  function withHighlights(text) {
    return String(text).split(/\*\*(.+?)\*\*/).map((piece, index) => (index % 2 ? make("strong", "about-key", piece) : piece));
  }

  function makeAbout() {
    const section = make("section", "section about");
    section.appendChild(make("h2", "section-title", "About us"));
    const card = make("div", "about-card");
    if (ABOUT.lead) card.appendChild(make("p", "about-lead", ABOUT.lead));
    card.appendChild(makeFacts());
    if (ABOUT.points?.length) {
      const list = make("ul", "about-points");
      for (const [symbol, text] of ABOUT.points) {
        const item = make("li", "about-point");
        const body = make("span");
        for (const part of Array.isArray(text) ? text : [text]) {
          if (typeof part === "string") { body.append(...withHighlights(part)); continue; }
          if (!/^https:\/\//.test(String(part?.href ?? ""))) { body.append(String(part?.text ?? "")); continue; }
          const link = make("a", "about-highlight", part.text);
          link.href = part.href;
          link.target = "_blank";
          link.rel = "noopener noreferrer";
          link.title = String(part.title ?? "Opens in a new tab");
          body.append(link);
        }
        item.append(aboutIcon(symbol), body);
        list.appendChild(item);
      }
      card.appendChild(list);
    }
    section.appendChild(card);
    return section;
  }

  function makeOverview() {
    const element = make("div", "panel");
    return {
      element,
      draw() {
        if (!data.clan) return;
        const members = data.clan.members ?? [];
        const row = make("div", "overview-row");
        row.append(makePodium(), makeFeed());
        // MVP of the day and Member of the week, side by side on a wide screen.
        const best = [makeMvp(), makeMemberOfWeek()].filter(Boolean);
        const bestRow = make("div", "mvp-row");
        bestRow.append(...best);
        element.replaceChildren(...(ABOUT ? [makeAbout()] : []), makeStats(members), makePlaying(members),
          ...(best.length ? [bestRow] : []), makeStandouts(members), row, makeTrends());
      },
    };
  }

  // --- Members ------------------------------------------------------------------------------------------

  const SORTS = [
    ["role", "Role", null],   // as the helper lists them: highest role first
    ["nickname", "Player", (a, b) => a.nickname.localeCompare(b.nickname)],
    ["battles", "Battles", (a, b) => b.battles - a.battles],
    ["winrate", "Win rate", (a, b) => per(b.wins, b.battles) - per(a.wins, a.battles)],
    ["wn8", "WN8", (a, b) => (b.wn8 ?? -1) - (a.wn8 ?? -1)],
    ["damage", "Avg. damage", (a, b) => per(b.damage, b.battles) - per(a.damage, a.battles)],
    ["rating", "PR", (a, b) => b.rating - a.rating],
    ["week", "This week", (a, b) => (b.week?.battles ?? -1) - (a.week?.battles ?? -1)],
    ["last", "Last battle", (a, b) => b.lastBattle - a.lastBattle],
    ["joined", "Joined", (a, b) => a.joined - b.joined],
  ];
  const NUMERIC = ["battles", "winrate", "wn8", "damage", "rating", "week"];
  const ACTIVITY = [["all", "Everyone"], ["active", "Played this week"], ["quiet", `Quiet ${QUIET_DAYS}–${INACTIVE_DAYS} days`], ["inactive", `Inactive ${INACTIVE_DAYS}+ days`]];

  function makeMembers() {
    const view = { sort: "role", search: "", activity: "all" };
    const element = make("div", "panel");
    const section = make("section", "section");
    const head = make("div", "section-head");
    const count = make("span", "section-count");
    head.append(make("h2", "section-title", "Members"), count);

    const tools = make("div", "tools");
    const search = make("input", "input");
    search.type = "search";
    search.placeholder = "Find a member";
    search.setAttribute("aria-label", "Find a member");
    search.addEventListener("input", () => { view.search = search.value.trim().toLowerCase(); draw(); });
    const chips = make("div", "chips");
    chips.setAttribute("role", "group");
    chips.setAttribute("aria-label", "How active");
    const chipButtons = ACTIVITY.map(([id, label]) => {
      const chip = make("button", `chip chip--${id}`);
      chip.type = "button";
      chip.dataset.label = label;
      chip.addEventListener("click", () => { view.activity = id; draw(); });
      chips.appendChild(chip);
      return [id, chip];
    });
    tools.append(search, chips);
    const quietNote = make("p", "panel-note quiet-note");

    const wrap = make("div", "table-wrap");
    const table = make("table", "members");
    const headRow = make("tr");
    const heads = [];
    for (const [id, label] of SORTS) {
      const th = make("th");
      th.scope = "col";
      if (NUMERIC.includes(id)) th.className = "num";
      const button = make("button", "sort-button", label);
      button.type = "button";
      button.addEventListener("click", () => { view.sort = id; draw(); });
      th.appendChild(button);
      heads.push([id, th]);
      headRow.appendChild(th);
    }
    const thead = make("thead");
    thead.appendChild(headRow);
    const tbody = make("tbody");
    table.append(thead, tbody);
    wrap.appendChild(table);
    section.append(head, tools, quietNote, wrap, make("p", "section-note",
      "WN8 and \"This week\" (battles since a week ago) come from the clan log, which looks at a few members every few minutes."));
    element.appendChild(section);

    function read(params) {
      const sort = params.get("sort");
      view.sort = SORTS.some(([id]) => id === sort) ? sort : "role";
      const show = params.get("show");
      view.activity = ACTIVITY.some(([id]) => id === show) ? show : "all";
      search.value = params.get("q") ?? "";
      view.search = search.value.trim().toLowerCase();
    }

    function draw() {
      writeHash("members", { sort: view.sort === "role" ? "" : view.sort, show: view.activity === "all" ? "" : view.activity, q: search.value.trim() });
      if (!data.clan) return;
      const extra = logged();
      const everyone = (data.clan.members ?? []).map((member) => ({ ...member, wn8: extra.get(member.accountId)?.wn8 ?? null, week: extra.get(member.accountId)?.week ?? null }));
      // "Played this week" takes in those playing now too.
      const kind = (member) => (activity(member).id === "now" ? "active" : activity(member).id);
      const byActivity = (id) => everyone.filter((member) => id === "all" || kind(member) === id);
      for (const [id, chip] of chipButtons) {
        chip.textContent = `${chip.dataset.label} (${byActivity(id).length})`;
        chip.classList.toggle("chip--on", id === view.activity);
        chip.setAttribute("aria-pressed", String(id === view.activity));
      }
      const inactive = byActivity("inactive");
      quietNote.hidden = view.activity !== "inactive" || !inactive.length;
      quietNote.textContent = `${inactive.length} member${inactive.length === 1 ? " hasn't" : "s haven't"} played in ${INACTIVE_DAYS}+ days: longest first.`;
      const sorter = view.activity === "inactive" && view.sort === "role"
        ? (a, b) => a.lastBattle - b.lastBattle   // who's been gone longest first
        : SORTS.find(([id]) => id === view.sort)[2];
      const shown = byActivity(view.activity).filter((member) => !view.search || member.nickname.toLowerCase().includes(view.search));
      if (sorter) shown.sort(sorter);
      for (const [id, th] of heads) th.setAttribute("aria-sort", id === view.sort ? (["nickname", "role", "joined"].includes(id) ? "ascending" : "descending") : "none");
      count.textContent = shown.length === everyone.length ? `${number(everyone.length)} members` : `${number(shown.length)} of ${number(everyone.length)}`;
      const fire = onFire();
      tbody.replaceChildren(...shown.map((member) => makeRow(member, fire)));
      if (!shown.length) {
        const row = make("tr");
        const cell = make("td", "empty", everyone.length ? "No members match." : "No members.");
        cell.colSpan = SORTS.length;
        row.appendChild(cell);
        tbody.appendChild(row);
      }
    }
    return { element, draw, read };
  }

  function makeRow(member, fire) {
    const row = make("tr");
    const cell = (content, className = "") => {
      const td = make("td", className);
      if (content instanceof Node) td.appendChild(content);
      else td.textContent = content;
      row.appendChild(td);
      return td;
    };
    const winRate = per(member.wins, member.battles) * 100;
    cell(member.roleName, "muted");
    cell(nameWithFlairs(member, "member-name", fire));
    cell(number(member.battles), "num");
    cell(member.battles ? percent(winRate) : "–", "num").style.color = member.battles ? winColour(winRate) : "";
    cell(member.wn8 == null ? "–" : number(member.wn8), "num").style.color = wn8Colour(member.wn8);
    cell(member.battles ? number(per(member.damage, member.battles)) : "–", "num");
    cell(member.rating ? number(member.rating) : "–", "num");
    cell(member.week ? number(member.week.battles) : "–", `num${member.week && !member.week.battles ? " muted" : ""}`);
    const state = activity(member);
    const last = make("span", `last last--${state.id}`, member.lastBattle ? ago(member.lastBattle) : "never");
    last.title = state.label;
    cell(last);
    cell(member.joined ? new Date(member.joined * 1000).toLocaleDateString() : "–", "muted");
    return row;
  }

  // --- Scoreboard ---------------------------------------------------------------------------------------

  function makeScoreboard() {
    const element = make("div", "panel");
    return {
      element,
      draw() {
        if (!data.clan) return;
        const section = make("section", "section");
        const head = make("div", "section-head");
        head.appendChild(make("h2", "section-title", "Scoreboard"));
        section.appendChild(head);
        const log = data.log;
        if (!log) { section.appendChild(make("p", "panel-note", logMissing())); element.replaceChildren(section); return; }
        const extra = logged();
        const members = (data.clan.members ?? []).map((member) => ({ ...member, ...extra.get(member.accountId), nickname: member.nickname }));
        const scored = members.filter((member) => member.score != null).sort((a, b) => b.score - a.score);
        const waiting = members.length - scored.length;
        head.appendChild(make("span", "section-count", `${number(scored.length)} counted${waiting ? `, ${number(waiting)} to go` : ""}`));

        const wrap = make("div", "table-wrap");
        const table = make("table", "members scoreboard");
        table.innerHTML = `<thead><tr><th class="num">#</th><th>Player</th><th>Rank</th><th class="num">Score</th>
          <th class="num" title="From WN8: ×1 at 900, +0.1 every 200 more">WN8 ×</th><th class="num">WN8</th><th class="num">Marks</th>
          <th class="num" title="Ace Tanker badges">Aces</th><th class="num">This week</th></tr></thead>`;
        const body = make("tbody");
        const fire = onFire();
        scored.forEach((member, index) => {
          const row = make("tr", index < 3 ? `scoreboard-top scoreboard-top--${index + 1}` : "");
          const rank = rankOf(member.score);
          const pill = make("span", "rank-pill", rank[1]);
          pill.style.setProperty("--rank", rank[2]);
          const next = RANKS.find(([min]) => min > member.score);
          pill.title = next ? `${number(next[0] - member.score)} to ${next[1]}` : "The top rank";
          const cells = [
            make("td", "num muted", `${index + 1}`), make("td"), make("td"),
            make("td", "num score", number(member.score)),
            make("td", "num", `×${(member.multiplier ?? 1).toFixed(2)}`),
            make("td", "num", member.wn8 == null ? "–" : number(member.wn8)),
            make("td", "num", member.marks ? `${number(member.marks[0] + member.marks[1] * 2 + member.marks[2] * 3)}` : "–"),
            make("td", "num", member.aces == null ? "–" : number(member.aces)),
            make("td", `num${member.week?.score > 0 ? " gain" : " muted"}`, member.week?.score != null ? signed(member.week.score) : "–"),
          ];
          cells[1].appendChild(nameWithFlairs(member, "member-name", fire));
          cells[2].appendChild(pill);
          cells[5].style.color = wn8Colour(member.wn8);
          cells[6].title = member.marks ? `${member.marks[2]} three-mark, ${member.marks[1]} two-mark, ${member.marks[0]} one-mark tanks` : "";
          row.append(...cells);
          body.appendChild(row);
        });
        if (!scored.length) {
          const row = make("tr");
          const cell = make("td", "empty", "Counting: the first scores are in within a few minutes.");
          cell.colSpan = 9;
          row.appendChild(cell);
          body.appendChild(row);
        }
        table.appendChild(body);
        wrap.appendChild(table);
        section.appendChild(wrap);

        const how = make("details", "how");
        how.appendChild(make("summary", "", "How the score is counted"));
        const rules = make("ul", "how-list");
        for (const line of [
          "Every battle 1 point, every win 2, every 500 damage 1, every kill 2, every tank spotted 1.",
          "Marks of excellence: 250, 750 or 2,000 points for one, two or three marks, times the tank's tier / 10.",
          "Mastery badges: Ace Tanker 500, 1st class 200, 2nd class 100, 3rd class 50.",
          "All of it times a WN8 multiplier: ×1 at WN8 900, 0.1 more for every 200 above (0.1 less below), from ×0.5 to ×2.5.",
        ]) rules.appendChild(make("li", "", line));
        const ranks = make("p", "how-ranks");
        RANKS.forEach(([min, name, colour], index) => {
          const pill = make("span", "rank-pill", `${name} ${number(min)}+`);
          pill.style.setProperty("--rank", colour);
          ranks.append(pill, index < RANKS.length - 1 ? " " : "");
        });
        how.append(rules, ranks);
        section.appendChild(how);
        element.replaceChildren(section);
      },
    };
  }

  // --- Roster -------------------------------------------------------------------------------------------

  const MASTERY = ["", "3rd class", "2nd class", "1st class", "Ace Tanker"];
  const PLAYERS_SHOWN = 12;   // per tank, until "+ N more"

  function makeRoster() {
    const view = { tier: 10, type: "all", search: "" };
    const element = make("div", "panel");
    const section = make("section", "section");
    const head = make("div", "section-head");
    const count = make("span", "section-count");
    head.append(make("h2", "section-title", "Roster"), count);
    const tools = make("div", "tools");
    const search = make("input", "input");
    search.type = "search";
    search.placeholder = "Find a tank";
    search.setAttribute("aria-label", "Find a tank");
    search.addEventListener("input", () => { view.search = search.value.trim().toLowerCase(); draw(); });
    const tiers = make("div", "chips");
    tiers.setAttribute("aria-label", "Tier");
    const tierButtons = [11, 10, 9, 8, 7, 6].map((tier) => {
      const chip = make("button", "chip", ROMAN[tier]);
      chip.type = "button";
      chip.addEventListener("click", () => { view.tier = tier; draw(); });
      tiers.appendChild(chip);
      return [tier, chip];
    });
    const types = make("div", "chips");
    types.setAttribute("aria-label", "Type");
    const typeButtons = [["all", "All types"], ...Object.entries(TYPES)].map(([id, label]) => {
      const chip = make("button", "chip", label);
      chip.type = "button";
      chip.addEventListener("click", () => { view.type = id; draw(); });
      types.appendChild(chip);
      return [id, chip];
    });
    tools.append(search, tiers, types);
    const list = make("ul", "roster");
    section.append(head, tools, list, make("p", "section-note",
      "Who has played each tank (Wargaming only says played, not still in the garage), most battles first."));
    element.appendChild(section);

    function read(params) {
      const tier = Number(params.get("tier"));
      view.tier = tierButtons.some(([id]) => id === tier) ? tier : 10;
      const type = params.get("type");
      view.type = typeButtons.some(([id]) => id === type) ? type : "all";
      search.value = params.get("q") ?? "";
      view.search = search.value.trim().toLowerCase();
    }

    function draw() {
      writeHash("roster", { tier: view.tier === 10 ? "" : view.tier, type: view.type === "all" ? "" : view.type, q: search.value.trim() });
      for (const [tier, chip] of tierButtons) { chip.classList.toggle("chip--on", tier === view.tier); chip.setAttribute("aria-pressed", String(tier === view.tier)); }
      for (const [id, chip] of typeButtons) { chip.classList.toggle("chip--on", id === view.type); chip.setAttribute("aria-pressed", String(id === view.type)); }
      if (!data.roster) {
        count.textContent = "";
        list.replaceChildren(make("li", "panel-note", data.rosterError || "Loading everyone's tanks…"));
        return;
      }
      const shown = data.roster.tanks.filter((tank) => (view.search ? true : tank.tier === view.tier)
        && (view.type === "all" || tank.type === view.type)
        && (!view.search || `${tank.name} ${tank.short}`.toLowerCase().includes(view.search)));
      count.textContent = `${number(shown.length)} tank${shown.length === 1 ? "" : "s"}`;
      list.replaceChildren(...shown.map(makeTank));
      if (!shown.length) list.appendChild(make("li", "panel-note", "No tank here."));
    }
    return { element, draw, read };
  }

  function makeTank(tank) {
    const item = make("li", `tank${tank.premium ? " tank--premium" : ""}`);
    const top = make("div", "tank-top");
    const image = make("img", "tank-image");
    const src = safeImage(tank.image);
    if (src) image.src = src;
    image.alt = "";
    image.loading = "lazy";
    const info = make("div", "tank-info");
    info.append(make("span", "tank-name", `${ROMAN[tank.tier]} ${tank.name}`),
      make("span", "tank-meta", `${TYPES[tank.type] ?? tank.type}${tank.premium ? " · Premium" : ""} · ${tank.players.length} player${tank.players.length === 1 ? "" : "s"}`));
    top.append(image, info);
    const players = make("ul", "tank-players");
    const chips = tank.players.map((player) => {
      const chip = make("li", `tank-player${player.mastery === 4 ? " tank-player--ace" : ""}`);
      chip.append(nameLink(player.nickname, "tank-player-name"), make("span", "tank-player-battles", number(player.battles)));
      chip.title = `${player.nickname}: ${number(player.battles)} battles, ${percent(per(player.wins, player.battles) * 100)} won${player.mastery ? ` · ${MASTERY[player.mastery]}` : ""}`;
      return chip;
    });
    players.append(...chips.slice(0, PLAYERS_SHOWN));
    if (chips.length > PLAYERS_SHOWN) {
      const more = make("button", "tank-more", `+ ${chips.length - PLAYERS_SHOWN} more`);
      more.type = "button";
      more.addEventListener("click", () => { more.replaceWith(...chips.slice(PLAYERS_SHOWN)); });
      players.appendChild(more);
    }
    item.append(top, players);
    return item;
  }

  async function loadRoster() {
    try {
      data.roster = await ask("/roster", { tag: TAG });
      data.rosterError = "";
    } catch (error) {
      data.rosterError = error.message;
    }
    if (currentTab() === "roster") panels.roster.draw();
  }

  // --- Join ---------------------------------------------------------------------------------------------

  const NICKNAME = /^[\w-]{3,24}$/;
  const NEEDS = [
    ["wn8", "WN8", (p) => p.wn8 ?? 0, number],
    ["battles", "Random battles", (p) => p.stats.battles, number],
    ["winRate", "Win rate", (p) => per(p.stats.wins, p.stats.battles) * 100, (v) => `${Number.isInteger(v) ? v : v.toFixed(2)}%`],
    ["tierTen", "Tier X tanks played", (p, tanks) => tanks.filter((tank) => tank.tier === 10 && tank.battles > 0).length, number],
  ].filter(([key]) => Number(JOIN[key]) > 0);

  function makeJoin() {
    const element = make("div", "panel");
    let drawn = false;
    return {
      element,
      draw() {
        if (!data.clan || drawn) return;
        drawn = true;
        const clan = data.clan;
        const section = make("section", "section join");
        section.appendChild(make("h2", "join-title", `Join ${clan.name} [${clan.tag}]`));
        if (ABOUT) section.appendChild(makeFacts());
        if (!NEEDS.length) {
          section.append(make("p", "join-welcome", "Everyone's welcome 👋"),
            ...(JOIN.welcome ? [make("p", "join-lead", JOIN.welcome)] : []));
        } else section.appendChild(make("p", "join-lead", "What it takes:"));
        if (NEEDS.length) {
          const list = make("ul", "join-needs");
          for (const [key, label, , format] of NEEDS) {
            const item = make("li", "join-need");
            item.append(make("span", "join-need-value", `${format(Number(JOIN[key]))}+`), make("span", "join-need-label", label));
            list.appendChild(item);
          }
          section.appendChild(list);
        }

        const form = make("form", "join-check");
        form.innerHTML = `<input class="input" name="nickname" type="search" placeholder="Your nickname (EU server)"
          aria-label="Your World of Tanks nickname (EU server)" spellcheck="false" maxlength="24" autocomplete="off">
          <button class="button" type="submit">Check me</button>`;
        const result = make("div", "join-result");
        let checks = 0;
        form.addEventListener("submit", async (event) => {
          event.preventDefault();
          const name = form.elements.nickname.value.trim();
          if (!NICKNAME.test(name)) { result.replaceChildren(make("p", "panel-note", "Type a World of Tanks nickname (3–24 letters, digits, _ or -).")); return; }
          const check = ++checks;
          result.replaceChildren(make("p", "panel-note", `Looking up ${name}…`));
          try {
            const player = await ask("/player", { name });
            const tanks = NEEDS.some(([key]) => key === "tierTen") ? (await ask("/garage", { account: player.accountId })).tanks ?? [] : [];
            if (check !== checks) return;
            result.replaceChildren(verdict(player, tanks));
          } catch (error) {
            if (check === checks) result.replaceChildren(make("p", "panel-note", error.message));
          }
        });
        if (NEEDS.length) section.append(form, result);   // nothing to check without requirements

        const ways = make("div", "join-ways");
        if (JOIN.note) ways.appendChild(make("p", "join-note", JOIN.note));
        const buttons = make("div", "join-buttons");
        if (/^https:\/\/(discord\.gg|discord\.com)\//.test(String(JOIN.discord ?? ""))) {
          const discord = make("a", "button button--discord", "Join our Discord ↗");
          discord.href = JOIN.discord;
          discord.target = "_blank";
          discord.rel = "noopener noreferrer";
          buttons.appendChild(discord);
        }
        if (clan.id) {
          const apply = make("a", "button button--quiet", "Apply on Wargaming ↗");
          apply.href = `https://eu.wargaming.net/clans/wot/${encodeURIComponent(clan.id)}/`;
          apply.target = "_blank";
          apply.rel = "noopener noreferrer";
          buttons.appendChild(apply);
        }
        ways.appendChild(buttons);
        section.appendChild(ways);
        element.replaceChildren(section);
      },
    };
  }

  /** ✓ or ✗ for each requirement, and what it adds up to. */
  function verdict(player, tanks) {
    const box = make("div", "verdict");
    const inClan = player.clan?.tag && player.clan.tag.toUpperCase() === TAG.toUpperCase();
    const list = make("ul", "verdict-list");
    let met = 0;
    for (const [key, label, read, format] of NEEDS) {
      const value = read(player, tanks);
      const ok = value >= Number(JOIN[key]);
      if (ok) met++;
      const item = make("li", `verdict-item verdict-item--${ok ? "ok" : "no"}`);
      item.append(make("span", "verdict-mark", ok ? "✓" : "✗"), make("span", "verdict-label", label),
        make("span", "verdict-value", `${format(value)} of ${format(Number(JOIN[key]))}`));
      list.appendChild(item);
    }
    const all = met === NEEDS.length;
    const line = make("p", `verdict-line${all ? " verdict-line--ok" : ""}`);
    line.append(nameLink(player.nickname),
      inClan ? " is already one of us." : all ? " meets every requirement: welcome aboard!" : ` meets ${met} of ${NEEDS.length}. Keep at it!`);
    box.append(line, list);
    return box;
  }

  // --- Loading ------------------------------------------------------------------------------------------

  let hero = null;
  async function load() {
    const [clanAnswer, logAnswer] = await Promise.allSettled([ask("/clan", { tag: TAG }), ask("/clanlog", { tag: TAG })]);
    if (clanAnswer.status === "rejected") {
      if (!data.clan) app.replaceChildren(make("p", "loading", clanAnswer.reason.message));
      return;   // a later try may work; what's on screen stays
    }
    const clan = clanAnswer.value;
    data.clan = clan;
    if (logAnswer.status === "fulfilled") { data.log = logAnswer.value?.at ? logAnswer.value : null; data.logError = ""; }
    else if (!data.log) data.logError = logAnswer.reason.status === 404 ? "" : `The clan log didn't answer: ${logAnswer.reason.message}`;

    document.title = `[${clan.tag}] ${clan.name}`;   // "[D4ME] Dopamine™" (the name comes with its ™)
    document.getElementById("brand").textContent = clan.name || "Dopamine";
    updated.textContent = `Updated ${new Date(clan.at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`;

    const nextHero = makeHero(clan);
    if (!hero) {
      tabBar = makeTabs();
      panels.overview = makeOverview();
      panels.members = makeMembers();
      panels.scoreboard = makeScoreboard();
      panels.roster = makeRoster();
      panels.join = makeJoin();
      app.replaceChildren(nextHero, tabBar, ...Object.values(panels).map((panel) => panel.element));
    } else {
      hero.replaceWith(nextHero);
    }
    hero = nextHero;
    showTab();
  }

  if (!API) app.replaceChildren(make("p", "loading", "The helper isn't set up yet (js/config.js)."));
  else {
    // Fresh numbers every REFRESH_MS while the page is in view, and at once on coming back to it after longer.
    let lastLoad = Date.now();
    load();
    const refresh = () => {
      if (document.hidden || Date.now() - lastLoad < REFRESH_MS) return;
      lastLoad = Date.now();
      load();
      if (data.roster && currentTab() === "roster") loadRoster();
    };
    setInterval(refresh, 60000);
    document.addEventListener("visibilitychange", refresh);
  }
})();
