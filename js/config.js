/* Dopamine (dopamine.sylent.eu): config.js
   The helper that asks Wargaming (Spotted's Cloudflare Worker, which must list this site in its
   ALLOWED_ORIGINS, and D4ME in its TRACKED_CLANS for the feed, trends and scoreboard), the clan's tag,
   Spotted (where each member's name leads), and what it takes to join. */
// Our Discord invite: the Join tab's button and the link in "About us".
const DOPAMINE_DISCORD = "https://discord.gg/xCxuQdevWY";

window.DOPAMINE = {
  api: "https://spotted.marttinjx.workers.dev",
  tag: "D4ME",
  spotted: "https://spotted.sylent.eu/",
  refreshMinutes: 10,

  // "About us" (on the Overview, and the facts on the Join tab). Flags are country codes (pictures from
  // flagcdn.com: Windows shows flag emoji as letters). Each point: an icon (globe, smile, coins, medal,
  // shield, chat: drawn in js/clan.js) and its text: a string, or a list of strings and { text, href, title }
  // (a highlighted link, opening in a new tab). **Words** between double stars are highlighted.
  about: {
    lead: "🧠 Dopamine acts on areas of the brain to give you feelings of pleasure, satisfaction and motivation.",
    schedule: "18:00–00:00",
    days: "3 days a week",
    // For the countdown: which days (0 Sunday to 6 Saturday), from when and for how many hours, on this zone's clock.
    // Without days there is no countdown, only the times above.
    play: { days: [], from: "18:00", hours: 6, zone: "Europe/Berlin" },
    // The Overview's three lines (all of the points below are on the Join page).
    short: [
      ["smile", "**Relaxed and friendly.** No stress, no demands, no toxicity."],
      ["globe", "**Players from 13 countries.** We speak English, Hrvatski and Srpski."],
      ["coins", "**Credit Boosters** every day at 8 PM CET."],
    ],
    languages: ["English", "Hrvatski", "Srpski"],
    countries: ["ba", "cz", "de", "fi", "fr", "gb", "hr", "lv", "md", "nl", "rs", "tr", "dk"],
    points: [
      ["globe", "We are an **international** clan."],
      ["smile", "**Relaxed, laid-back, friendly** clan. Here to have **fun** and enjoy the game **without stress, demands or obligations**. We’re not chasing Clan Wars or grinding Skirmishes. We’re here to **play tanks, platoon and hang out** with friendly people who love the game for what it is."],
      ["coins", "**Credit Boosters** (daily at **8 PM CET**)."],
      ["medal", ["Complete and collect **“Tour of Duty Missions”**, get your ",
        { text: "Carro 45 t", href: "https://worldoftanks.eu/en/tankopedia/50849-It20_Carro_Combattimento_45t/", title: "The Carro 45 t on World of Tanks' Tankopedia" }, "."]],
      ["shield", "**Chill atmosphere, no toxicity.** Respect and you will be respected."],
      ["chat", [{ text: "Discord", href: DOPAMINE_DISCORD, title: "Join our Discord" }, " for easy communication."]],
    ],
  },

  // The Join tab: no requirements, everyone's welcome. (To ask for something after all, add any of
  // wn8, battles, winRate (%) or tierTen (tier X tanks played) with the minimum: the tab then lists
  // them, with a "Check me" box.) How to get in touch: the Discord invite and the note.
  join: {
    welcome: "No requirements, no stats checks. If you're friendly and like playing tanks with good people, you're one of us already.",
    discord: DOPAMINE_DISCORD,        // an invite link (https://discord.gg/…), shown as a button when set
    note: "Say hi on our Discord, apply on Wargaming's clan page, or message any of us in game.",
  },
};
