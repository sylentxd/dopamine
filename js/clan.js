/* Dopamine (dopamine.sylent.eu): clan.js
   The clan's page: its emblem, tag, name and motto; its numbers (win rate and damage over all the
   members' battles, average personal rating, who played this week); the standouts (best win rate,
   most battles, best damage, highest rating); and every member in a table that sorts and searches.
   A member's name opens their stats on Spotted. The numbers come from Spotted's helper (/clan) and
   refresh every few minutes while the page is open. Behind it all, one of Spotted's screenshots. */

(() => {
  "use strict";

  const CONFIG = window.DOPAMINE ?? {};
  const API = String(CONFIG.api || "").replace(/\/+$/, "");
  const TAG = String(CONFIG.tag || "D4ME");
  const SPOTTED = String(CONFIG.spotted || "https://spotted.sylent.eu/");
  const REFRESH_MS = (Number(CONFIG.refreshMinutes) || 10) * 60000;
  const STANDOUT_BATTLES = 1000;   // win rate and damage standouts need at least this many battles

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
  const safeImage = (src) => {
    const secure = String(src ?? "").replace(/^http:\/\//, "https://");
    return /^https:\/\/([\w-]+\.)*(wgcdn\.co|worldoftanks\.eu|wargaming\.net)\//.test(secure) ? secure : "";
  };
  const clanColour = (colour) => (/^#[0-9a-f]{6}$/i.test(colour) ? colour : "");
  const WIN_TIERS = [[0, "#d9534f"], [46, "#f0883e"], [48, "#e6c84a"], [50, "#7ccf5a"], [52, "#3fb950"], [55, "#4aa8ff"], [60, "#b07cf5"]];
  const winColour = (value) => (WIN_TIERS.filter((tier) => value >= tier[0]).at(-1) ?? WIN_TIERS[0])[1];
  const playerLink = (nickname) => `${SPOTTED}?player=${encodeURIComponent(nickname)}`;

  async function ask(path, params) {
    let response;
    try {
      response = await fetch(`${API}${path}?${new URLSearchParams(params)}`);
    } catch {
      throw new Error("Couldn't reach the helper. Check your connection and try again.");
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new Error(data?.error || "Wargaming didn't answer. Try again in a minute.");
    return data;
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

  // --- The clan -----------------------------------------------------------------------------------------

  function makeHero(clan) {
    const hero = make("header", "hero");
    const emblem = safeImage(clan.emblem);
    if (emblem) {
      const image = make("img", "hero-emblem");
      image.src = emblem;
      image.alt = "";
      hero.appendChild(image);
    }
    const tag = make("p", "hero-tag", `[${clan.tag}]`);
    if (clanColour(clan.color)) tag.style.color = clanColour(clan.color);
    hero.append(tag, make("h1", "hero-name", clan.name));
    if (clan.motto) hero.appendChild(make("p", "hero-motto", clan.motto));
    const bits = [`${number(clan.count)} member${clan.count === 1 ? "" : "s"}`, "EU server"];
    if (clan.leader) bits.push(`led by ${clan.leader}`);
    if (clan.created) bits.push(`since ${new Date(clan.created * 1000).getFullYear()}`);
    hero.appendChild(make("p", "hero-meta", bits.join(" · ")));
    return hero;
  }

  function makeStats(members) {
    const sum = (key) => members.reduce((total, member) => total + member[key], 0);
    const battles = sum("battles");
    const rated = members.filter((member) => member.rating);
    const weekAgo = Date.now() / 1000 - 7 * 86400;
    const active = members.filter((member) => member.lastBattle > weekAgo).length;
    const winRate = per(sum("wins"), battles) * 100;
    const box = make("section", "stats");
    const tile = (value, label, { colour, note } = {}) => {
      const item = make("div", "stat");
      const big = make("span", "stat-value", value);
      if (colour) big.style.color = colour;
      item.append(big, make("span", "stat-label", label));
      if (note) item.title = note;
      return item;
    };
    box.append(
      tile(number(members.length), "Members"),
      tile(percent(winRate), "Win rate", { colour: winColour(winRate), note: "Over all the members' battles together" }),
      tile(number(per(sum("damage"), battles)), "Avg. damage", { note: "Over all the members' battles together" }),
      tile(number(per(rated.reduce((total, member) => total + member.rating, 0), rated.length)), "Avg. personal rating", { note: "Wargaming's personal rating, the members' average" }),
      tile(number(battles), "Battles together"),
      tile(`${active} / ${members.length}`, "Played this week", { note: "Members with a battle in the last 7 days" }),
    );
    return box;
  }

  /** The best at each thing: a card each, the name leading to Spotted. */
  function makeStandouts(members) {
    const seasoned = members.filter((member) => member.battles >= STANDOUT_BATTLES);
    const best = (list, score) => list.reduce((top, member) => (!top || score(member) > score(top) ? member : top), null);
    const picks = [
      ["Best win rate", best(seasoned, (m) => per(m.wins, m.battles)), (m) => percent(per(m.wins, m.battles) * 100)],
      ["Best damage", best(seasoned, (m) => per(m.damage, m.battles)), (m) => `${number(per(m.damage, m.battles))} a battle`],
      ["Highest rating", best(members, (m) => m.rating), (m) => `${number(m.rating)} PR`],
      ["Most battles", best(members, (m) => m.battles), (m) => `${number(m.battles)} battles`],
    ].filter(([, member]) => member);
    const section = make("section", "section");
    section.appendChild(make("h2", "section-title", "Standouts"));
    const list = make("ul", "standouts");
    for (const [label, member, show] of picks) {
      const item = make("li", "standout");
      const name = make("a", "standout-name", member.nickname);
      name.href = playerLink(member.nickname);
      item.append(make("span", "standout-label", label), name, make("span", "standout-value", show(member)));
      list.appendChild(item);
    }
    section.append(list, make("p", "section-note", `Win rate and damage among members with ${number(STANDOUT_BATTLES)}+ battles.`));
    return section;
  }

  const SORTS = [
    ["role", "Role", null],   // as the helper lists them: highest role first
    ["nickname", "Player", (a, b) => a.nickname.localeCompare(b.nickname)],
    ["battles", "Battles", (a, b) => b.battles - a.battles],
    ["winrate", "Win rate", (a, b) => per(b.wins, b.battles) - per(a.wins, a.battles)],
    ["damage", "Avg. damage", (a, b) => per(b.damage, b.battles) - per(a.damage, a.battles)],
    ["rating", "PR", (a, b) => b.rating - a.rating],
    ["last", "Last battle", (a, b) => b.lastBattle - a.lastBattle],
    ["joined", "Joined", (a, b) => a.joined - b.joined],
  ];
  const view = { sort: "role", search: "", members: [] };

  function makeMembers() {
    const section = make("section", "section");
    const head = make("div", "section-head");
    const count = make("span", "section-count");
    head.append(make("h2", "section-title", "Members"), count);
    const search = make("input", "input");
    search.type = "search";
    search.placeholder = "Find a member";
    search.setAttribute("aria-label", "Find a member");
    search.addEventListener("input", () => { view.search = search.value.trim().toLowerCase(); draw(); });

    const wrap = make("div", "table-wrap");
    const table = make("table", "members");
    const headRow = make("tr");
    const heads = [];
    for (const [id, label] of SORTS) {
      const th = make("th");
      th.scope = "col";
      if (["battles", "winrate", "damage", "rating"].includes(id)) th.className = "num";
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
    section.append(head, search, wrap);

    function draw() {
      const sorter = SORTS.find(([id]) => id === view.sort)[2];
      const shown = view.members.filter((member) => !view.search || member.nickname.toLowerCase().includes(view.search));
      if (sorter) shown.sort(sorter);
      for (const [id, th] of heads) th.setAttribute("aria-sort", id === view.sort ? (["nickname", "role", "joined"].includes(id) ? "ascending" : "descending") : "none");
      count.textContent = shown.length === view.members.length ? `${number(view.members.length)} members` : `${number(shown.length)} of ${number(view.members.length)}`;
      tbody.replaceChildren(...shown.map(makeRow));
      if (!shown.length) {
        const row = make("tr");
        const cell = make("td", "empty", view.members.length ? "No members match." : "No members.");
        cell.colSpan = SORTS.length;
        row.appendChild(cell);
        tbody.appendChild(row);
      }
    }
    view.draw = draw;
    return section;
  }

  function makeRow(member) {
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
    const link = make("a", "member-name", member.nickname);
    link.href = playerLink(member.nickname);
    link.title = `${member.nickname} on Spotted`;
    cell(link);
    cell(number(member.battles), "num");
    cell(member.battles ? percent(winRate) : "–", "num").style.color = member.battles ? winColour(winRate) : "";
    cell(member.battles ? number(per(member.damage, member.battles)) : "–", "num");
    cell(member.rating ? number(member.rating) : "–", "num");
    cell(member.lastBattle ? ago(member.lastBattle) : "–", "muted");
    cell(member.joined ? new Date(member.joined * 1000).toLocaleDateString() : "–", "muted");
    return row;
  }

  // --- Loading ------------------------------------------------------------------------------------------

  let parts = null;   // what's on screen: { hero, stats, standouts }
  async function load() {
    let clan;
    try {
      clan = await ask("/clan", { tag: TAG });
    } catch (error) {
      if (!parts) app.replaceChildren(make("p", "loading", error.message));
      return;   // a later try may work; what's on screen stays
    }
    const members = clan.members ?? [];
    document.title = `${clan.name} [${clan.tag}] · World of Tanks clan`;
    document.getElementById("brand").textContent = clan.name || "Dopamine";
    // The tab's icon: the clan's emblem.
    const emblem = safeImage(clan.emblem);
    if (emblem) {
      let icon = document.querySelector('link[rel="icon"]');
      if (!icon) { icon = make("link"); icon.rel = "icon"; document.head.appendChild(icon); }
      icon.href = emblem;
    }
    updated.textContent = `Updated ${new Date(clan.at * 1000).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}.`;
    const next = { hero: makeHero(clan), stats: makeStats(members), standouts: makeStandouts(members) };
    if (!parts) {
      app.replaceChildren(next.hero, next.stats, next.standouts, makeMembers());
    } else {
      for (const key of Object.keys(next)) parts[key].replaceWith(next[key]);
    }
    parts = next;
    view.members = members;
    view.draw();
  }

  if (!API) app.replaceChildren(make("p", "loading", "The helper isn't set up yet (js/config.js)."));
  else {
    load();
    setInterval(() => { if (!document.hidden) load(); }, REFRESH_MS);
  }
})();
