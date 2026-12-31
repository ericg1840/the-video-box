(function () {
  "use strict";

  // A phone that scanned the TV's QR code (?remote=ROOM) gets the remote page, not the TV.
  const guestRoom = new URLSearchParams(location.search).get("remote");
  if (guestRoom && /^[A-Za-z2-9]{4,8}$/.test(guestRoom) && window.VBRemote) {
    window.VBRemote.startGuest(guestRoom.toUpperCase());
    return;
  }

  const FACTS = window.VIDEO_FACTS || {};           // by video code
  const ARTIST_FACTS = window.ARTIST_FACTS || {};   // by artist name

  const YEAR_FACTS = window.YEAR_FACTS || {};       // by year
  const YEAR_OF = {};                               // video code -> release year
  Object.entries(window.VIDEO_YEARS || {}).forEach(([y, codes]) => codes.split(" ").forEach((c) => { YEAR_OF[c] = Number(y); }));

  const STORAGE_KEY = "videobox.custom";
  const YEAR_KEY = "videobox.year";
  const DECADE_KEY = "videobox.decade";
  const REQUESTS_KEY = "videobox.requests"; // { YouTube id: times asked for }
  const BDAY_KEY = "videobox.birthday";
  const BDAY_VIDEOS = 2;            // videos per birthday before moving on to the next
  // The birthdays worth a stop: [age, what the title card says]
  const BIG_BIRTHDAYS = [
    [0, "was born"], [10, "turned 10: double digits!"], [13, "became a teenager"], [16, "turned sweet 16"], [18, "turned 18"], [21, "turned 21"],
    [30, "turned 30"], [40, "turned 40"], [50, "turned the big 5-0"], [60, "turned 60"], [70, "turned 70"], [80, "turned 80"], [90, "turned 90"],
  ];
  const YEAR_MIN_VIDEOS = 4;        // a year needs this many videos to be offered
  const FAVS_KEY = "videobox.favs";
  const FACTS_KEY = "videobox.facts";
  const HISTORY_KEY = "videobox.history";
  const HISTORY_MAX = 12;
  const CODE_LEN = 4;               // digits in a request code
  const CUSTOM_FIRST = 9900;        // viewer-added videos use 9900-9999
  const QUEUE_TARGET = 3;           // keep this many videos in "Coming up"
  const LOWER_THIRD_MS = 9000;      // how long the code/title graphic stays up
  const STATIC_MS = 650;            // static burst between videos
  const MAX_CONSECUTIVE_ERRORS = 10;

  // Phantom callers who "order" videos when you haven't.
  const CITIES = [
    "Miami, FL", "Tulsa, OK", "Cleveland, OH", "Fresno, CA", "Boise, ID", "Omaha, NE",
    "Memphis, TN", "Spokane, WA", "Albany, NY", "Duluth, MN", "El Paso, TX", "Mobile, AL",
    "Tucson, AZ", "Dayton, OH", "Reno, NV", "Akron, OH", "Toledo, OH", "Wichita, KS",
    "Peoria, IL", "Macon, GA", "Flint, MI", "Erie, PA", "Shreveport, LA", "Provo, UT",
  ];

  // Programming blocks: "channels" that limit which videos the phantom callers request.
  // Your own orders always play, whatever the block.
  const AUTO_EVERY = 6;             // videos per block in Auto-Rotate
  const BUMPER_MS = 3400;           // how long the "NOW ENTERING" card stays up
  const MODE_KEY = "videobox.block";
  const VHS_KEY = "videobox.vhs";
  const TV_KEY = "videobox.tv";
  // TV sets: look-and-feel by decade. The 90s Videovision is the default;
  // "auto" swaps the set to match the decade of the channel you're watching.
  const TV_SETS = [
    { id: "90s", name: "90s Videovision", sub: "The classic", color: "#19e3d0" },
    { id: "70s", name: "70s Console", sub: "Wood grain & rotary dials", color: "#ff7a1a" },
    { id: "80s", name: "80s Black Box", sub: "Black plastic & neon", color: "#ff2bd6" },
    { id: "2000s", name: "2000s Flat Screen", sub: "Wide, glossy & slim", color: "#3aa0ff" },
    { id: "holiday", name: "Holiday Edition", sub: "Party lights & seasonal colours", color: "#ff3b4e" },
    { id: "auto", name: "Match the channel", sub: "The set changes with the decade or holiday", color: "#ffe23d" },
  ];
  const TV_BY_ID = Object.fromEntries(TV_SETS.map((t) => [t.id, t]));
  const TV_FOR_BLOCK = { "70s": "70s", "80s": "80s", "2000s": "2000s", xmas: "holiday", newyear: "holiday", halloween: "holiday", valentine: "holiday" }; // every other block uses the 90s set
  // Holiday seasons: [month, day] ranges (month 0 = January). The season's channel is the default
  // until you pick something else, and it joins Auto-Rotate. New Year's wraps over the year end.
  const SEASONS = [
    { block: "valentine", from: [1, 1], to: [1, 14] },
    { block: "halloween", from: [9, 1], to: [9, 31] },
    { block: "xmas", from: [11, 1], to: [11, 26] },
    { block: "newyear", from: [11, 27], to: [0, 2] },
  ];
  const SEASON_BLOCK = (function () {
    const now = new Date();
    const md = now.getMonth() * 100 + now.getDate();
    const hit = SEASONS.find((x) => {
      const f = x.from[0] * 100 + x.from[1], t = x.to[0] * 100 + x.to[1];
      return f <= t ? md >= f && md <= t : md >= f || md <= t;
    });
    return hit ? hit.block : null;
  })();
  const OSD_MS = 2600;              // how long the "CH 08" display stays up
  const THURSDAY = new Date().getDay() === 4;
  // filed under pop/indie on the menu, but too old for the Modern Mix channel
  const OLDER_POP = ["1000", "1040", "1052", "1054", "1055", "2712", "2713", "2714", "2715", "2716"];
  const DECADES = [1970, 1980, 1990, 2000, 2010, 2020];
  const decadeName = (d) => (d < 2000 ? `${d % 100}s` : `${d}s`);
  const NEW_WAVE = /a-ha|blondie|tears for fears|human league|the police|duran duran|new order|talk talk|depeche mode|talking heads|inxs|eurythmics|kajagoogoo|pet shop boys|men at work|b-52|psychedelic furs|simple minds|the cars|the smiths|billy idol|berlin|erasure|madness|alphaville|spandau ballet|bangles|culture club|soft cell|devo|dexys|toni basil|nena|go-go/i;
  // the big shout-along anthems, by code
  const ROCK_SINGALONG = new Set(("1100 1102 1103 1105 1109 1119 1128 1129 1130 1131 " +
    "1501 1522 1534 1554 1564 1595 1601 1616 1665 1667 1698").split(" "));
  // ch = the channel number shown on the TV's on-screen display
  const BLOCKS = [
    { id: "all", ch: 3, name: "All Hits", tag: "", sub: "Everything, everywhere", genres: null, color: "#ff2bd6" },
    { id: "70s", ch: 7, name: "Totally 70s", tag: "70s", sub: "Disco, glam & AM gold", genres: ["70s"], color: "#ff7a1a" },
    { id: "80s", ch: 8, name: "Totally 80s", tag: "80s", sub: "Big hair, bigger hooks", genres: ["80s"], color: "#ff2bd6" },
    { id: "90s", ch: 9, name: "Totally 90s", tag: "90s", sub: "Pop, R&B & rock", genres: ["90s", "90s-rock"], color: "#19e3d0" },
    { id: "newwave", ch: 10, name: "New Wave 80s", tag: "WAVE", sub: "Synths, eyeliner & 80s pop", match: (v) => v.genre === "80s" && NEW_WAVE.test(v.artist), color: "#19e3d0" },
    { id: "90srnb", ch: 6, name: "90s R&B", tag: "90sRB", sub: "New jack swing & slow jams", match: (v) => v.genre === "rnb" && YEAR_OF[v.code] >= 1990 && YEAR_OF[v.code] < 2000, color: "#ff4d8d" },
    { id: "singalong", ch: 5, name: "Rock Singalong", tag: "ROCK", sub: "Classic anthems everybody knows", match: (v) => ROCK_SINGALONG.has(v.code), color: "#ff7a1a" },
    // name, tag and sub follow whichever decade is picked
    { id: "decade", ch: 4, get name() { return `${decadeName(theDecade)} Shuffle`; }, get tag() { return decadeName(theDecade); },
      get sub() { return `Every genre, ${theDecade} to ${theDecade + 9}`; },
      match: (v) => Math.floor(YEAR_OF[v.code] / 10) * 10 === theDecade && v.genre !== "xmas" && v.genre !== "newyear", color: "#9dff3b" },
    { id: "grunge", ch: 11, name: "Grunge & Alt Hour", tag: "ALT", sub: "Flannel required", genres: ["90s-rock"], color: "#7b3cff" },
    { id: "2000s", ch: 12, name: "2000s Flashback", tag: "00s", sub: "Y2K pop & nu-metal", genres: ["2000s"], color: "#ffe23d" },
    { id: "country", ch: 13, name: "Country Roads", tag: "CNTRY", sub: "Boots, trucks & heartbreak", genres: ["country"], color: "#ff7a1a" },
    { id: "throwback", ch: 14, name: THURSDAY ? "Throwback Thursday" : "Throwback Mix", tag: "MIX", sub: "70s · 80s · 90s", genres: ["70s", "80s", "90s", "90s-rock"], color: "#7b3cff" },
    // Holiday channels: their own videos (3000s) plus a few favourites from the main menu (extra = video ids)
    { id: "xmas", ch: 25, name: "🎄 Christmas Channel", tag: "XMAS", sub: "Carols, classics & sleigh bells", genres: ["xmas"], color: "#e0243c", holiday: true },
    { id: "newyear", ch: 1, name: "🎆 New Year's Eve", tag: "NYE", sub: "Countdown party hits", genres: ["newyear"], color: "#e6b422", holiday: true,
      extra: ["QGJuMBdaqIw", "rblt2EtFfC4", "hHUbLv4ThOo", "eH3giaIzONA", "PIb6AZdTr-A", "uSD4vsh1zDA", "OPf0YbXqDm0"] },
    { id: "halloween", ch: 31, name: "🎃 Halloween Spooktacular", tag: "BOO", sub: "Monster mashes & creepy classics", genres: ["halloween"], color: "#ff7a1a", holiday: true,
      extra: ["qeMFqkcPYcg", "Ypkv0HeUvTc"] },
    { id: "valentine", ch: 2, name: "💘 Valentine's Hour", tag: "LUV", sub: "Slow jams & love songs", genres: ["valentine"], color: "#ff4d8d", holiday: true,
      extra: ["3JWTaaS7LdU", "LjhCEhWiKXk", "WQnAxOQxQIU", "JkK8g6FMEXE", "Y0pdQU87dc8", "2Vv-BfVoq4g"] },
    { id: "hiphop", ch: 16, name: "Yo! Rhyme Time", tag: "RAP", sub: "Old school to new school hip-hop", genres: ["hip-hop"], color: "#ff7a1a" },
    { id: "rnb", ch: 17, name: "Slow Jam Lounge", tag: "R&B", sub: "R&B, new jack swing & smooth harmonies", genres: ["rnb"], color: "#ff4d8d" },
    { id: "dance", ch: 18, name: "Club Box", tag: "DANCE", sub: "House, techno, funk & floor-fillers", genres: ["electronic", "funk"], color: "#19e3d0" },
    { id: "latin", ch: 19, name: "Latin Heat", tag: "LATIN", sub: "Pop, cumbia & reggaeton", genres: ["latin"], color: "#ffe23d" },
    { id: "kpop", ch: 20, name: "K-Pop Now", tag: "K-POP", sub: "Perfect choreography, every time", genres: ["kpop"], color: "#ff8fe0" },
    { id: "pop", ch: 21, name: "Modern Mix", tag: "POP", sub: "Pop & indie from the late 2000s on", match: (v) => ["pop", "indie"].includes(v.genre) && !OLDER_POP.includes(v.code), color: "#3aa0ff" },
    { id: "weird", ch: 23, name: "Weird & Wonderful", tag: "WEIRD", sub: "Parodies, novelties & internet legends", genres: ["novelty"], color: "#9dff3b" },
    // match(v) picks videos by something other than genre
    { id: "facts", ch: 22, name: "💬 Pop Facts", tag: "FACTS", sub: "Famous videos and the stories behind them", match: (v) => !!FACTS[v.code], color: "#9ad8ff" },
    // name, tag and sub follow whichever year is picked
    { id: "year", ch: 24, get name() { return `The Year Was ${theYear}`; }, get tag() { return String(theYear); },
      get sub() { return `The hits of ${theYear}, and what else was going on`; }, match: (v) => inYear(v, theYear), color: "#ffb347" },
    // name and years follow whoever's birthday it is
    { id: "birthday", ch: 26, get name() { return bday && bday.name ? `🎂 ${possessive(bday.name)} Birthday` : "🎂 Birthday"; }, tag: "BDAY",
      sub: "The hits of every big birthday, from the year you were born", match: (v) => bdayAges().some((age) => inYear(v, bday.year + age)), color: "#ff8fe0" },
    { id: "karaoke", ch: 27, name: "🎤 Karaoke Night", tag: "SING", sub: "Sign up on your phone, then grab the mic",
      match: (v) => v.genre === "karaoke" && (SEASON_BLOCK === "xmas" || !/christmas/i.test(v.title)), color: "#19e3d0" },
    { id: "favs", ch: 99, name: "♥ My Favorites", tag: "FAVS", sub: "Your own personal channel", match: (v) => favs.has(v.id), color: "#ff5a7a" },
    { id: "auto", ch: 15, name: "Auto-Rotate", tag: "AUTO", sub: `A new block every ${AUTO_EVERY} videos`, genres: null, color: "#ffe23d" },
  ];
  const BLOCK_BY_ID = Object.fromEntries(BLOCKS.map((b) => [b.id, b]));
  const AUTO_ROTATION = ["70s", "80s", "90s", "grunge", "hiphop", "2000s", "dance", "rnb", "country"].concat(SEASON_BLOCK ? [SEASON_BLOCK] : []);

  const GENRE_LABELS = {
    xmas: "Christmas",
    newyear: "New Year's",
    halloween: "Halloween",
    valentine: "Valentine's",
    pop: "Pop",
    rock: "Rock",
    "70s": "70s",
    "80s": "80s",
    "90s": "90s",
    "90s-rock": "90s Rock",
    "2000s": "2000s",
    "hip-hop": "Hip-Hop",
    latin: "Latin",
    funk: "Funk",
    indie: "Indie",
    electronic: "Electronic",
    country: "Country",
    rnb: "R&B",
    kpop: "K-Pop",
    novelty: "Weird & Wonderful",
    karaoke: "🎤 Karaoke",
    custom: "Viewer Picks",
  };

  const $ = (id) => document.getElementById(id);
  const els = {
    powerScreen: $("power-screen"),
    power: $("power"),
    toggle: $("toggle"),
    skip: $("skip"),
    led: $("led"),
    staticEl: $("static"),
    lowerThird: $("lower-third"),
    ltCode: $("lt-code"),
    ltArtist: $("lt-artist"),
    ltTitle: $("lt-title"),
    ltFrom: $("lt-from"),
    bugCode: $("bug-code"),
    bugBlock: $("bug-block"),
    tvSet: document.querySelector(".tv"),
    chinCh: $("chin-ch"),
    shareBtn: $("share"),
    tvModeBtn: $("tvmode"),
    tvExit: $("tv-exit"),
    tvHelp: $("tv-help"),
    linkNote: $("link-note"),
    tvChips: $("tv-chips"),
    screen: document.querySelector(".tv-screen"),
    picture: $("picture"),
    vhs: $("vhs"),
    osd: $("osd"),
    osdMain: $("osd-main"),
    osdSub: $("osd-sub"),
    powerToggle: $("power-toggle"),
    chUp: $("ch-up"),
    chDown: $("ch-down"),
    vhsToggle: $("vhs-toggle"),
    bumper: $("bumper"),
    bumperName: $("bumper-name"),
    bumperSub: $("bumper-sub"),
    guideChips: $("guide-chips"),
    guideNow: $("guide-now"),
    search: $("search"),
    searchCount: $("search-count"),
    searchBy: $("search-by"),
    lcd: document.querySelector(".lcd"),
    lcdDigits: $("lcd-digits"),
    lcdMsg: $("lcd-msg"),
    keypad: $("keypad"),
    queue: $("queue"),
    menuTabs: $("menu-tabs"),
    menuList: $("menu-list"),
    addForm: $("add-form"),
    addInput: $("add-input"),
    addStatus: $("add-status"),
    tickerText: $("ticker-text"),
    fact: $("fact"),
    factTag: $("fact-tag"),
    factText: $("fact-text"),
    factsToggle: $("facts-toggle"),
    quiz: $("quiz"),
    quizScore: $("quiz-score"),
    quizBar: $("quiz-bar"),
    quizMsg: $("quiz-msg"),
    quizChoices: $("quiz-choices"),
    quizToggle: $("quiz-toggle"),
    fav: $("fav"),
    yearPick: $("year-pick"),
    yearDown: $("year-down"),
    yearUp: $("year-up"),
    yearSpin: $("year-spin"),
    decadeRow: $("decade-row"),
    topCard: $("top-card"),
    topList: $("top-list"),
    tvHelpYear: $("tv-help-year"),
    bumperKicker: $("bumper-kicker"),
    bdayForm: $("bday-form"),
    bdayName: $("bday-name"),
    bdayYear: $("bday-year"),
    singRow: $("sing-row"),
    singer: $("singer"),
    historyList: $("history-list"),
  };

  let player = null;
  let playerReady = false;
  let poweredOn = false;
  let current = null;        // { video, from, mine }
  let queue = [];            // upcoming { video, from, mine }
  let bag = [];              // shuffle bag for phantom requests
  let dialed = "";
  let menuGenre = "all";
  let query = "";
  const YEARS = [...new Set(Object.values(YEAR_OF))].sort((a, b) => a - b)
    .filter((y) => window.VIDEO_POOL.filter((v) => inYear(v, y)).length >= YEAR_MIN_VIDEOS);
  let theYear = loadYear();
  let theDecade = loadDecade();
  let bday = loadBirthday();                   // { name, year } or null
  let bdayStep = 0;                            // how many birthday videos have been lined up
  let bdayShown = 0;                           // year of the last birthday title card
  let requests = loadRequests();
  let favs = new Set(loadList(FAVS_KEY));      // YouTube ids
  let played = loadList(HISTORY_KEY);          // YouTube ids, newest first
  let mode = loadMode();     // selected block id (a BLOCKS id)
  let autoIndex = 0;         // position in AUTO_ROTATION while mode === "auto"
  let autoCount = 0;         // videos played in the current auto block
  let bumperTimer = 0;
  let osdTimer = 0;
  let vhsTimer = 0;          // schedules the next random tracking glitch
  let glitchTimer = 0;
  let vhsOn = loadVhs();
  let tvChoice = loadTv();   // a TV_SETS id; "90s" unless the viewer picked another
  let powerTimers = [];
  let consecutiveErrors = 0;
  let lowerThirdTimer = 0;
  let lcdResetTimer = 0;
  const broken = new Set();

  // ---------- catalog ----------

  function loadList(key) {
    try {
      const list = JSON.parse(localStorage.getItem(key) || "[]");
      return Array.isArray(list) ? list.filter((x) => typeof x === "string") : [];
    } catch (e) {
      return [];
    }
  }

  function saveList(key, list) {
    try { localStorage.setItem(key, JSON.stringify([...list])); } catch (e) { /* ignore */ }
  }

  function loadCustom() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      const list = raw ? JSON.parse(raw) : [];
      return Array.isArray(list) ? list.filter((v) => v && typeof v.id === "string") : [];
    } catch (e) {
      return [];
    }
  }

  function saveCustom() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(custom)); } catch (e) { /* ignore */ }
  }

  let custom = loadCustom();

  // Viewer-added videos live in 9900-9999; re-code any saved under an older code scheme.
  custom.forEach((v) => { if (String(v.code).length !== CODE_LEN || Number(v.code) < CUSTOM_FIRST) v.code = null; });
  custom.forEach((v) => { if (!v.code) v.code = nextCustomCode(); });
  custom = custom.filter((v) => v.code);
  saveCustom();

  function catalog() {
    return window.VIDEO_POOL.concat(custom.map((v) => ({ ...v, genre: "custom" })));
  }

  function byCode(code) {
    return catalog().find((v) => v.code === code) || null;
  }

  function nextCustomCode() {
    for (let n = CUSTOM_FIRST; n <= CUSTOM_FIRST + 99; n++) {
      const code = String(n);
      if (!custom.some((v) => v.code === code)) return code;
    }
    return null;
  }

  function parseVideoId(input) {
    const s = input.trim();
    if (/^[\w-]{11}$/.test(s)) return s;
    try {
      const url = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`); // "youtube.com/watch?v=..." is fine too
      if (url.hostname.endsWith("youtu.be")) {
        const id = url.pathname.slice(1, 12);
        return /^[\w-]{11}$/.test(id) ? id : null;
      }
      const v = url.searchParams.get("v");
      if (v && /^[\w-]{11}$/.test(v)) return v;
      const m = url.pathname.match(/\/(?:embed|shorts|live)\/([\w-]{11})/);
      if (m) return m[1];
    } catch (e) { /* not a URL */ }
    return null;
  }

  // ---------- queue ----------

  function pick(arr) { return arr[Math.floor(Math.random() * arr.length)]; }

  function loadMode() {
    try {
      const saved = localStorage.getItem(MODE_KEY);
      return BLOCK_BY_ID[saved] && !notReady(saved) ? saved : (SEASON_BLOCK || "all");
    } catch (e) {
      return SEASON_BLOCK || "all";
    }
  }

  function activeBlock() {
    return BLOCK_BY_ID[mode === "auto" ? AUTO_ROTATION[autoIndex] : mode];
  }

  // Videos the phantom callers may request right now.
  function blockPool() {
    const b = activeBlock();
    // karaoke versions only turn up where you'd expect them
    const ok = catalog().filter((v) => !broken.has(v.id) && (v.genre !== "karaoke" || b.id === "karaoke" || b.id === "favs"));
    const pool = ok.filter((v) => b.match ? b.match(v)
      : !b.genres || b.genres.includes(v.genre) || (b.extra && b.extra.includes(v.id)));
    return pool.length ? pool : ok; // e.g. the last favorite was just removed
  }

  function resetUpcoming() {
    queue = queue.filter((q) => q.mine || q.guest);
    bag = [];
    bdayStep = 0;
    bdayShown = 0;
    topUpQueue();
    renderQueue();
  }

  function setMode(id) {
    if (!BLOCK_BY_ID[id] || id === mode || partyBusy()) return;
    if (id === "birthday" && !bday) {
      setLcd(null, "WHOSE BIRTHDAY IS IT?", true);
      resetLcdSoon();
      els.bdayName.focus();
      return;
    }
    if (id === "favs" && !favs.size) {
      setLcd(null, "PRESS ♥ TO ADD A FAVORITE", true);
      resetLcdSoon();
      return;
    }
    mode = id;
    try { localStorage.setItem(MODE_KEY, mode); } catch (e) { /* ignore */ }
    if (mode === "karaoke") { // put the songs in easy reach
      menuGenre = "karaoke";
      query = els.search.value = "";
      renderMenuTabs();
      renderMenu();
    }
    tuneIn();
  }

  // Channels with nothing to show until you've set them up.
  function notReady(id) { return (id === "favs" && !favs.size) || (id === "birthday" && !bday); }

  // Start the selected channel from the top.
  function tuneIn() {
    autoIndex = 0;
    autoCount = 0;
    resetUpcoming();
    renderGuide();
    applyTv(true);
    if (poweredOn) {
      playNext();
      if (!isSinger(current)) showBumper(); // a singer's own card stays up
      showChannelOsd();
      vhsGlitch(1400);
    }
  }

  // ---------- shuffle by decade ----------

  function loadDecade() {
    let saved = 0;
    try { saved = Number(localStorage.getItem(DECADE_KEY)); } catch (e) { /* ignore */ }
    return DECADES.includes(saved) ? saved : 1990;
  }

  // Pick a decade and tune to its shuffle. Picking it again deals a fresh mix.
  function setDecade(d) {
    if (!DECADES.includes(d) || partyBusy()) return;
    theDecade = d;
    try { localStorage.setItem(DECADE_KEY, String(d)); } catch (e) { /* ignore */ }
    if (mode === "decade") tuneIn(); else setMode("decade");
    if (!poweredOn) powerOn();
  }

  function renderDecades() {
    els.decadeRow.querySelectorAll("[data-decade]").forEach((b) =>
      b.setAttribute("aria-pressed", String(mode === "decade" && Number(b.dataset.decade) === theDecade)));
  }

  // ---------- most requested ----------

  function loadRequests() {
    try {
      const saved = JSON.parse(localStorage.getItem(REQUESTS_KEY) || "{}");
      return saved && typeof saved === "object" ? saved : {};
    } catch (e) {
      return {};
    }
  }

  function countRequest(video) {
    requests[video.id] = (Number(requests[video.id]) || 0) + 1;
    try { localStorage.setItem(REQUESTS_KEY, JSON.stringify(requests)); } catch (e) { /* ignore */ }
    renderTop();
  }

  function renderTop() {
    const top = catalog().filter((v) => requests[v.id] > 0)
      .sort((a, b) => requests[b.id] - requests[a.id] || a.code.localeCompare(b.code)).slice(0, 5);
    els.topCard.hidden = !top.length;
    els.topList.innerHTML = "";
    top.forEach((v) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      b.type = "button";
      b.title = `Order ${v.code} again`;
      const code = document.createElement("span");
      code.className = "q-code";
      code.textContent = v.code;
      const name = document.createElement("span");
      name.className = "top-name";
      name.textContent = videoLabel(v) || `Video ${v.id}`;
      const count = document.createElement("b");
      count.textContent = `×${requests[v.id]}`;
      b.append(code, name, count);
      b.addEventListener("click", () => dialCode(v.code));
      li.appendChild(b);
      els.topList.appendChild(li);
    });
  }

  function clearRequests() {
    requests = {};
    try { localStorage.removeItem(REQUESTS_KEY); } catch (e) { /* ignore */ }
    renderTop();
  }

  // ---------- guests vote to skip ----------

  let playKey = 0;                  // changes with every video, so a late tap can't skip the next one
  const skipVotes = new Set();      // phone ids

  const voters = () => new Set(remoteHost ? remoteHost.guests().map((g) => g.pid) : []);
  const canVoteSkip = () => !!(poweredOn && current && !party && !isSinger(current)); // singers finish their song

  function skipTally() {
    const here = voters();
    return { votes: [...skipVotes].filter((pid) => here.has(pid)).length, need: Math.floor(here.size / 2) + 1 };
  }

  function checkSkip() {
    const { votes, need } = skipTally();
    if (!canVoteSkip() || !votes || votes < need) return false;
    playNext();
    showOsd("SKIPPED", "BY GUEST VOTE");
    return true;
  }

  function voteSkip(guest, key) {
    if (!canVoteSkip() || key !== playKey) return { ok: false, msg: "Too late for that one" };
    if (skipVotes.has(guest.pid)) return { ok: false, msg: "You already voted" };
    skipVotes.add(guest.pid);
    const { votes, need } = skipTally();
    if (checkSkip()) return { ok: true, msg: "Skipped!" };
    showOsd(`SKIP VOTE ${votes} OF ${need}`, "GUESTS CAN VOTE ON THEIR PHONES");
    remoteChanged();
    return { ok: true, msg: `Voted. ${votes} of ${need} needed` };
  }

  // ---------- The Year Was… ----------

  // Holiday videos sit out: nobody wants sleigh bells in the middle of 1984.
  function inYear(v, y) {
    return YEAR_OF[v.code] === y && v.genre !== "xmas" && v.genre !== "newyear";
  }

  function loadYear() {
    let saved = 0;
    try { saved = Number(localStorage.getItem(YEAR_KEY)); } catch (e) { /* ignore */ }
    return YEARS.includes(saved) ? saved : YEARS.includes(1985) ? 1985 : YEARS[0];
  }

  // Pick a year and tune to its channel.
  function setYear(y) {
    if (!YEARS.includes(y) || (y === theYear && mode === "year")) return;
    if (partyBusy()) { renderYear(); return; }
    theYear = y;
    try { localStorage.setItem(YEAR_KEY, String(y)); } catch (e) { /* ignore */ }
    if (mode === "year") tuneIn(); else setMode("year");
  }

  function stepYear(dir) {
    setYear(YEARS[YEARS.indexOf(theYear) + dir]);
  }

  function spinYear() {
    setYear(pick(YEARS.filter((y) => y !== theYear)));
  }

  function renderYear() {
    if (!els.yearPick.options.length) YEARS.forEach((y) => els.yearPick.add(new Option(String(y), String(y))));
    els.yearPick.value = String(theYear);
    els.yearDown.disabled = theYear === YEARS[0];
    els.yearUp.disabled = theYear === YEARS[YEARS.length - 1];
    els.tvHelpYear.hidden = mode !== "year";
  }

  // ---------- Birthday mode ----------

  function loadBirthday() {
    try {
      const b = JSON.parse(localStorage.getItem(BDAY_KEY) || "null");
      return b && agesFor(b.year).length ? { name: String(b.name || "").slice(0, 14), year: b.year } : null;
    } catch (e) {
      return null;
    }
  }

  // The big birthdays that fall in years we have videos for.
  function agesFor(born) {
    return BIG_BIRTHDAYS.map(([age]) => age).filter((age) => YEARS.includes(born + age));
  }

  function bdayAges() { return bday ? agesFor(bday.year) : []; }

  function possessive(name) { return /s$/i.test(name) ? `${name}'` : `${name}'s`; }

  function startBirthday(name, year) {
    if (!agesFor(year).length) return;
    if (partyBusy()) return;
    bday = { name: name.trim().slice(0, 14), year };
    try { localStorage.setItem(BDAY_KEY, JSON.stringify(bday)); } catch (e) { /* ignore */ }
    if (mode === "birthday") tuneIn(); else setMode("birthday");
    if (!poweredOn) powerOn();
    if (!tvMode) els.picture.scrollIntoView({ block: "center" });
  }

  // "1996 / the year Ana turned 21", whenever the videos move on to another birthday.
  function birthdayCard(v) {
    const year = YEAR_OF[v.code];
    const stop = BIG_BIRTHDAYS.find(([age]) => bday.year + age === year);
    if (!stop || year === bdayShown) return;
    bdayShown = year;
    showCard("THE YEAR", String(year), `${bday.name || "you"} ${bday.name ? stop[1] : stop[1].replace("was", "were")}`, "#ff8fe0");
  }

  function renderBirthday() {
    if (!els.bdayYear.options.length) {
      els.bdayYear.add(new Option("Year", ""));
      const last = YEARS[YEARS.length - 1];
      for (let y = last; y >= last - 105; y--) if (agesFor(y).length) els.bdayYear.add(new Option(String(y), String(y)));
      if (bday) {
        els.bdayName.value = bday.name;
        els.bdayYear.value = String(bday.year);
      }
    }
  }

  // ---------- Karaoke ----------

  const NEXT_UP_S = 20;             // warn the next singer this long before the song ends
  const FILLER_CUT_MS = 8000;       // time to get to the mic when nobody else is singing
  let warned = null;                // the queue item we've already announced
  let cutTimer = 0;

  function isSinger(q) { return !!q && q.video.genre === "karaoke" && !!(q.mine || q.guest); }
  function singerName(q) { return q.guest ? q.from : q.singer || ""; }

  function announceNext(q) {
    warned = q;
    showOsd(`NEXT UP: ${(singerName(q) || "you").toUpperCase()}`, q.video.title.replace(" (Karaoke)", "").toUpperCase());
  }

  // Someone signed up while the channel was just playing songs to itself: don't make them wait for the end.
  function cutToSinger() {
    if (mode !== "karaoke" || party || !poweredOn || !current || isSinger(current) || current.mine || current.guest || !isSinger(queue[0])) return;
    if (warned === queue[0]) return; // already on their way
    const filler = current;
    announceNext(queue[0]);
    clearTimeout(cutTimer);
    cutTimer = setTimeout(() => { if (current === filler && !party && isSinger(queue[0])) playNext(); }, FILLER_CUT_MS);
  }

  function singerTick() {
    if (party || !poweredOn || !playerReady || !current || !isSinger(queue[0]) || warned === queue[0]) return;
    const dur = player.getDuration();
    if (dur > 60 && dur - player.getCurrentTime() < NEXT_UP_S) announceNext(queue[0]);
  }
  setInterval(singerTick, 1000);

  // CH▲ / CH▼: step through the programming blocks like TV channels.
  function stepChannel(dir) {
    const i = BLOCKS.findIndex((b) => b.id === mode);
    let j = i;
    do j = (j + dir + BLOCKS.length) % BLOCKS.length;
    while (notReady(BLOCKS[j].id));
    setMode(BLOCKS[j].id);
  }

  function advanceAuto() {
    autoIndex = (autoIndex + 1) % AUTO_ROTATION.length;
    autoCount = 0;
    resetUpcoming();
    renderGuide();
    applyTv(true);
    showBumper();
    showChannelOsd();
  }

  function drawRandom() {
    const busy = new Set(queue.map((q) => q.video.id));
    if (current) busy.add(current.video.id);
    if (activeBlock().id === "birthday") { // oldest birthday first, a couple of videos each, then round again
      const ages = bdayAges();
      const year = bday.year + ages[Math.floor(bdayStep / BDAY_VIDEOS) % ages.length];
      const fresh = catalog().filter((v) => inYear(v, year) && !busy.has(v.id) && !broken.has(v.id));
      const unseen = fresh.filter((v) => !played.includes(v.id));
      if (fresh.length) { bdayStep++; return pick(unseen.length ? unseen : fresh); }
    }
    for (let attempt = 0; attempt < 2; attempt++) {
      if (!bag.length) {
        bag = blockPool();
        for (let i = bag.length - 1; i > 0; i--) {
          const j = Math.floor(Math.random() * (i + 1));
          [bag[i], bag[j]] = [bag[j], bag[i]];
        }
      }
      while (bag.length) {
        const v = bag.shift();
        if (!busy.has(v.id) && !broken.has(v.id)) return v;
      }
    }
    return null;
  }

  function topUpQueue() {
    while (queue.length < QUEUE_TARGET) {
      const v = drawRandom();
      if (!v) break;
      queue.push({ video: v, from: pick(CITIES), mine: false });
    }
  }

  // Your orders go ahead of phantom callers, behind your earlier orders.
  // `who` is set for a phone guest ({ id, pid, label }): their orders queue behind yours and earlier guests'.
  function order(video, who) {
    // (a karaoke song the channel is playing to itself can still be signed up for)
    if (current && current.video.id === video.id && !(video.genre === "karaoke" && !isSinger(current))) return { ok: false, msg: who ? "That one's on the air now!" : "ON THE AIR NOW!" };
    const existing = queue.findIndex((q) => q.video.id === video.id);
    if (existing !== -1 && (queue[existing].mine || queue[existing].guest)) return { ok: false, msg: who ? "Already in line" : "ALREADY ORDERED" };
    if (existing !== -1) queue.splice(existing, 1);
    // your orders go ahead of guests', except that singers take turns
    let pos = queue.findIndex((q) => !q.mine && !((who || video.genre === "karaoke") && q.guest));
    if (pos === -1) pos = queue.length;
    const item = who ? { video, from: who.label, guest: true, gid: phoneId(who) } : { video, from: "YOU", mine: true };
    if (!who && video.genre === "karaoke") {
      item.singer = els.singer.value.trim();
      els.singer.value = ""; // ready for the next person
    }
    queue.splice(pos, 0, item);
    renderQueue();
    countRequest(video);
    if (!who && !poweredOn) powerOn();
    else cutToSinger();
    if (who) return { ok: true, msg: pos === 0 ? "Added! You're up next" : `Added! #${pos + 1} in line` };
    return { ok: true, msg: pos === 0 ? "ORDER OK · UP NEXT" : `ORDER OK · #${pos + 1} IN LINE` };
  }

  // ---------- playback ----------

  function playNext() {
    if (mode === "auto" && autoCount >= AUTO_EVERY) advanceAuto();
    topUpQueue();
    let item = queue.shift();
    topUpQueue();
    if (!item) { // a one-video channel (a single favorite) just plays it again
      const again = blockPool();
      if (again.length) item = { video: pick(again), from: pick(CITIES), mine: false };
    }
    if (!item) {
      setLcd(null, "NO VIDEOS AVAILABLE");
      return;
    }
    endQuiz();
    resetFacts();
    current = item;
    playKey++;
    skipVotes.clear();
    delete els.lowerThird.dataset.shownFor;
    els.lowerThird.classList.remove("show");
    // Name That Video: only for videos you didn't pick yourself
    if (quizOn && item.video.genre !== "karaoke" && !item.mine && !item.guest && item.video.title && item.video.artist) startQuiz(item);
    if (!item.mystery) addHistory(item.video);
    autoCount++;
    renderGuideStatus();
    burstStatic();
    if (Math.random() < 0.25) vhsGlitch(900);
    if (isSinger(item)) showCard("NOW SINGING", singerName(item) || item.video.title.replace(" (Karaoke)", ""), singerName(item) ? videoLabel(item.video).replace(" (Karaoke)", "") : item.video.artist, "#19e3d0");
    else if (activeBlock().id === "birthday" && !item.mystery) birthdayCard(item.video);
    if (playerReady) loadCurrent();
    renderNowPlaying();
    renderQueue();
    renderMenu();
  }

  // A mystery video starts partway in, so there's a tune to guess from; the reveal rewinds it.
  function loadCurrent() {
    if (current.mystery) {
      player.loadVideoById({ videoId: current.video.id, startSeconds: QUIZ_START_S });
      waitForSound(current);
    } else player.loadVideoById(current.video.id);
  }

  // The quiz screens cover the player, so before asking anything make sure a song can really be heard.
  // Browsers may start YouTube muted, or refuse to start it until it's tapped; an ad may come first. If the
  // song isn't going after a few seconds, uncover the player so whatever YouTube wants can be dealt with.
  function waitForSound(item) {
    clearInterval(soundTimer);
    const began = Date.now();
    let from = null;
    item.held = false;
    soundTimer = setInterval(() => {
      if (current !== item || !item.mystery || !poweredOn) { clearInterval(soundTimer); return; }
      const muted = player.isMuted && player.isMuted();
      if (muted) player.unMute();
      if (player.getVolume && player.getVolume() === 0) player.setVolume(100);
      const t = player.getCurrentTime() || 0;
      if (muted || player.getPlayerState() !== YT.PlayerState.PLAYING) from = null;
      else if (from === null) from = t;
      else if (t > from + 0.2) {
        clearInterval(soundTimer);
        soundReady(item);
        return;
      }
      if (Date.now() - began > SOUND_WAIT_MS) holdQuiz(item);
    }, 300);
  }

  function holdQuiz(item) {
    if (!item || !item.mystery || item.held) return;
    item.held = true;
    if (party) party.hold(true);
    else {
      els.quiz.classList.add("peek");
      els.quizMsg.textContent = WAITING_TEXT;
    }
  }

  function soundReady(item) {
    // They've seen the video while it was uncovered. Now that YouTube is going, ask about another one
    // (once: if that one gets stuck too, carry on with it rather than go round in circles).
    if (item.held && !soundSwapped) {
      soundSwapped = true;
      if (party) party.skip(); else playNext();
      return;
    }
    if (party) party.playing(); else startQuizClock();
  }

  const SOUND_WAIT_MS = 5000;
  const WAITING_TEXT = "Waiting for YouTube… If the song doesn't start, tap the video.";
  let soundTimer = 0;
  let soundSwapped = false;

  function later(fn, ms) { powerTimers.push(setTimeout(fn, ms)); }
  function clearPowerTimers() { powerTimers.forEach(clearTimeout); powerTimers = []; }

  function powerOn() {
    if (poweredOn) return;
    poweredOn = true;
    clearPowerTimers();
    els.screen.classList.remove("dot");
    els.powerScreen.hidden = true;
    els.linkNote.hidden = true;
    els.picture.classList.remove("crt-off");
    els.picture.classList.add("crt-on");
    later(() => els.picture.classList.remove("crt-on"), 700);
    els.led.classList.add("on");
    els.powerToggle.classList.add("on");
    sweep(70, 400, 0.18, 0.06);
    playNext();
    if (!isSinger(current)) showBumper();
    showChannelOsd();
    scheduleVhs();
  }

  // Old-school CRT shut-off: the picture collapses to a line, then a dot, then nothing.
  function powerOff() {
    if (!poweredOn) return;
    poweredOn = false;
    if (party) party.close();
    clearPowerTimers();
    [lowerThirdTimer, bumperTimer, osdTimer, vhsTimer, glitchTimer].forEach(clearTimeout);
    els.lowerThird.classList.remove("show");
    els.bumper.classList.remove("show");
    els.osd.classList.remove("show");
    els.vhs.classList.remove("on");
    els.picture.classList.remove("crt-on", "glitch");
    els.picture.classList.add("crt-off");
    els.led.classList.remove("on");
    els.powerToggle.classList.remove("on");
    els.chinCh.textContent = "--";
    endQuiz();
    resetFacts();
    if (playerReady && player.stopVideo) player.stopVideo();
    current = null;
    renderFavButton();
    delete els.lowerThird.dataset.shownFor;
    els.bugCode.textContent = "";
    document.title = "The Video Box";
    sweep(1800, 40, 0.4, 0.05);
    renderMenu();
    remoteChanged(); // phones show that the TV is off
    later(() => els.screen.classList.add("dot"), 450);
    later(() => {
      els.screen.classList.remove("dot");
      els.powerScreen.classList.add("off");
      els.powerScreen.hidden = false;
    }, 1300);
  }

  function togglePlay() {
    if (!poweredOn || !playerReady || (party && party.asking() && !(current && current.held))) return;
    if (player.getPlayerState() === YT.PlayerState.PLAYING) player.pauseVideo();
    else player.playVideo();
  }

  function skip() {
    if (!poweredOn) powerOn();
    else if (party && party.running()) party.skip();
    else {
      playNext();
      showChannelOsd();
    }
  }

  // ---------- on-screen graphics ----------

  function burstStatic() {
    els.staticEl.classList.add("on");
    hissSound();
    setTimeout(() => els.staticEl.classList.remove("on"), STATIC_MS);
  }

  function showLowerThird() {
    if (!current || current.mystery) return;
    const v = current.video;
    els.ltCode.textContent = v.code;
    els.ltArtist.textContent = v.artist || "";
    const year = YEAR_OF[v.code];
    els.ltTitle.textContent = v.title ? `"${v.title}"${year ? ` (${year})` : ""}` : "";
    els.ltFrom.textContent = isSinger(current) && singerName(current) ? `🎤 SUNG BY ${singerName(current).toUpperCase()}`
      : current.shared ? "★ SENT BY A FRIEND ★"
      : current.mine ? "★ REQUESTED BY YOU ★" : `REQUESTED FROM ${current.from.toUpperCase()}`;
    els.lowerThird.classList.add("show");
    clearTimeout(lowerThirdTimer);
    lowerThirdTimer = setTimeout(() => els.lowerThird.classList.remove("show"), LOWER_THIRD_MS);
  }

  function loadTv() {
    try {
      const saved = localStorage.getItem(TV_KEY);
      return TV_BY_ID[saved] ? saved : (SEASON_BLOCK ? "auto" : "90s");
    } catch (e) {
      return SEASON_BLOCK ? "auto" : "90s";
    }
  }

  function currentTv() {
    if (tvChoice !== "auto") return tvChoice;
    if (activeBlock().id === "decade") return theDecade < 1980 ? "70s" : theDecade < 1990 ? "80s" : theDecade < 2000 ? "90s" : "2000s";
    if (activeBlock().id === "newwave") return "80s";
    if (activeBlock().id === "year") return theYear < 1980 ? "70s" : theYear < 1990 ? "80s" : theYear < 2000 ? "90s" : "2000s";
    return TV_FOR_BLOCK[activeBlock().id] || "90s";
  }

  // Put the chosen TV set on the page (styles key off <html data-tv="...">).
  function applyTv(animate) {
    const tv = currentTv();
    const root = document.documentElement;
    // which holiday's colours the Holiday Edition set wears: the channel's own, else the current season's
    const hb = activeBlock();
    const holiday = tv === "holiday" ? (hb.holiday ? hb.id : (SEASON_BLOCK || "xmas")) : "";
    const changed = root.dataset.tv !== tv || (root.dataset.holiday || "") !== holiday;
    root.dataset.tv = tv;
    if (holiday) root.dataset.holiday = holiday; else delete root.dataset.holiday;
    if (changed && animate && poweredOn) {
      els.tvSet.classList.remove("swap");
      void els.tvSet.offsetWidth; // restart the animation
      els.tvSet.classList.add("swap");
      later(() => els.tvSet.classList.remove("swap"), 600);
    }
    renderTvChips();
  }

  function setTvChoice(id) {
    if (!TV_BY_ID[id] || id === tvChoice) return;
    tvChoice = id;
    try { localStorage.setItem(TV_KEY, tvChoice); } catch (e) { /* ignore */ }
    applyTv(true);
    // the Holiday Edition set means holiday music: tune to the season's channel (Christmas out of season)
    if (id === "holiday" && !activeBlock().holiday) setMode(SEASON_BLOCK || "xmas");
  }

  function renderTvChips() {
    els.tvChips.innerHTML = "";
    TV_SETS.forEach((t) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "block-chip";
      btn.style.setProperty("--c", t.color);
      btn.setAttribute("aria-pressed", String(t.id === tvChoice));
      btn.title = t.id === "auto" ? `${t.sub} (showing the ${currentTv()} set now)` : t.sub;
      btn.textContent = t.name;
      btn.addEventListener("click", () => setTvChoice(t.id));
      els.tvChips.appendChild(btn);
    });
  }

  function pad2(n) { return String(n).padStart(2, "0"); }

  // The little green on-screen display a TV flashes when you change channel.
  function showOsd(main, sub) {
    els.osdMain.textContent = main;
    els.osdSub.textContent = sub || "";
    els.osd.classList.add("show");
    clearTimeout(osdTimer);
    osdTimer = setTimeout(() => els.osd.classList.remove("show"), OSD_MS);
  }

  function showChannelOsd() {
    if (party) return; // the quiz has the screen
    const b = activeBlock();
    showOsd(`CH ${pad2(b.ch)}`, b.name.toUpperCase());
  }

  function loadVhs() {
    try {
      const saved = localStorage.getItem(VHS_KEY);
      if (saved === "on") return true;
      if (saved === "off") return false;
    } catch (e) { /* ignore */ }
    return !(window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }

  // A brief tracking glitch: the picture jitters and a bright band rolls up the screen.
  function vhsGlitch(ms) {
    if (!vhsOn || !poweredOn) return;
    els.picture.classList.remove("glitch");
    els.vhs.classList.remove("on");
    void els.picture.offsetWidth; // restart the animations
    els.picture.classList.add("glitch");
    els.vhs.classList.add("on");
    clearTimeout(glitchTimer);
    glitchTimer = setTimeout(() => {
      els.picture.classList.remove("glitch");
      els.vhs.classList.remove("on");
    }, ms || 1200);
  }

  function scheduleVhs() {
    clearTimeout(vhsTimer);
    if (!vhsOn || !poweredOn) return;
    vhsTimer = setTimeout(() => { vhsGlitch(1200); scheduleVhs(); }, 20000 + Math.random() * 35000);
  }

  function renderVhsButton() {
    els.vhsToggle.setAttribute("aria-pressed", String(vhsOn));
  }

  function toggleVhs() {
    vhsOn = !vhsOn;
    try { localStorage.setItem(VHS_KEY, vhsOn ? "on" : "off"); } catch (e) { /* ignore */ }
    renderVhsButton();
    if (vhsOn) {
      scheduleVhs();
      vhsGlitch(900);
    } else {
      clearTimeout(vhsTimer);
      clearTimeout(glitchTimer);
      els.picture.classList.remove("glitch");
      els.vhs.classList.remove("on");
    }
  }

  function showBumper() {
    const b = activeBlock();
    if (b.id === "all") return;
    if (b.id === "year") showCard("THE YEAR WAS", String(theYear), b.sub, b.color);
    else if (b.id === "birthday") showCard("🎈 HAPPY BIRTHDAY 🎈", bday.name || "TO YOU", `Your life in music videos, from ${bday.year + bdayAges()[0]}`, b.color);
    else showCard("NOW ENTERING", b.name, b.sub, b.color);
  }

  function showCard(kicker, name, sub, color) {
    if (party) return;
    els.bumper.style.setProperty("--c", color);
    els.bumperKicker.textContent = kicker;
    els.bumperName.textContent = name;
    els.bumperSub.textContent = sub;
    els.bumper.classList.remove("show");
    void els.bumper.offsetWidth; // restart the animation
    els.bumper.classList.add("show");
    clearTimeout(bumperTimer);
    bumperTimer = setTimeout(() => els.bumper.classList.remove("show"), BUMPER_MS);
  }

  function renderGuide() {
    els.guideChips.innerHTML = "";
    BLOCKS.forEach((b) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "block-chip";
      btn.style.setProperty("--c", b.color);
      btn.setAttribute("aria-pressed", String(b.id === mode));
      const inSeason = b.id === SEASON_BLOCK;
      btn.title = inSeason ? `${b.sub} · in season now` : b.sub;
      btn.textContent = inSeason ? `${b.name} ★` : b.name;
      btn.addEventListener("click", () => setMode(b.id));
      els.guideChips.appendChild(btn);
    });
    renderYear();
    renderDecades();
    renderBirthday();
    els.singRow.hidden = mode !== "karaoke";
    renderGuideStatus();
  }

  function renderGuideStatus() {
    const b = activeBlock();
    let text = mode === "all"
      ? `ON NOW: CH ${pad2(b.ch)} All Hits · ${blockPool().length} videos in rotation`
      : `ON NOW: CH ${pad2(b.ch)} ${b.name} · ${b.sub}`;
    if (mode === "auto") text += ` · next block in ${Math.max(0, AUTO_EVERY - autoCount)}`;
    els.guideNow.textContent = text;
    if (party) party.refresh();
    els.bugBlock.textContent = mode === "all" ? "" : b.tag;
    els.chinCh.textContent = poweredOn ? pad2(b.ch) : "--";
  }

  function renderNowPlaying() {
    if (!current) return;
    const v = current.video;
    renderFavButton();
    if (current.mystery) {
      els.bugCode.textContent = "????";
      document.title = "Name That Video · The Video Box";
      remoteChanged();
      return;
    }
    els.bugCode.textContent = v.code;
    remoteChanged();
    document.title = v.title ? `#${v.code} ${v.title} · The Video Box` : "The Video Box";
  }

  function renderQueue() {
    els.queue.innerHTML = "";
    queue.forEach((q) => {
      const li = document.createElement("li");
      if (q.mine) li.className = "mine";
      else if (q.guest) li.className = "guest";
      const code = document.createElement("span");
      code.className = "q-code";
      const secret = isSecret(q);
      code.textContent = secret ? "????" : q.video.code;
      const meta = document.createElement("div");
      meta.className = "q-meta";
      const t = document.createElement("div");
      t.textContent = secret ? "Mystery video" : videoLabel(q.video) || `Video ${q.video.id}`;
      const f = document.createElement("div");
      f.className = "q-from";
      f.textContent = q.shared ? "★ from a friend" 
        : isSinger(q) && singerName(q) ? `🎤 ${singerName(q)}`
        : q.mine ? "★ your order" : q.guest ? `📱 ${q.from}` : `ordered from ${q.from}`;
      meta.append(t, f);
      li.append(code, meta);
      els.queue.appendChild(li);
    });
    remoteChanged();
  }

  // Lowercase, strip accents and punctuation: "Sinéad O'Connor" -> "sinead o connor".
  function norm(s) {
    return String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "")
      .replace(/[^a-z0-9]+/g, " ").trim();
  }

  const SEARCH_HINTS = { all: "Search artist, song, genre or code…", song: "Search song titles…", artist: "Search artists…" };
  let searchBy = "all"; // "all", "song" (titles only) or "artist"
  const hayCache = new Map();
  function haystack(v) {
    const key = `${searchBy} ${v.id}`;
    let h = hayCache.get(key);
    if (h === undefined) {
      h = norm(searchBy === "song" ? v.title : searchBy === "artist" ? v.artist :
        `${v.code} ${v.artist} ${v.title} ${GENRE_LABELS[v.genre] || v.genre} ${YEAR_OF[v.code] || ""}`);
      h += " " + h.replace(/ /g, ""); // so "acdc" finds "AC/DC"
      hayCache.set(key, h);
    }
    return h;
  }

  function searchResults() {
    const tokens = norm(query).split(" ").filter(Boolean);
    return catalog()
      .filter((v) => tokens.length ? tokens.every((t) => haystack(v).includes(t)) : (menuGenre === "all" || (menuGenre === "favs" ? favs.has(v.id) : v.genre === menuGenre)))
      .sort((a, b) => a.code.localeCompare(b.code));
  }

  function renderMenuTabs() {
    const genres = [...new Set(catalog().map((v) => v.genre))];
    const order = Object.keys(GENRE_LABELS);
    genres.sort((a, b) => order.indexOf(a) - order.indexOf(b));
    if (favs.size) genres.unshift("favs");
    if (menuGenre !== "all" && !genres.includes(menuGenre)) menuGenre = "all";
    els.menuTabs.innerHTML = "";
    ["all", ...genres].forEach((g) => {
      const b = document.createElement("button");
      b.type = "button";
      b.setAttribute("role", "tab");
      b.setAttribute("aria-selected", String(!norm(query) && g === menuGenre));
      b.textContent = g === "all" ? "All" : g === "favs" ? "♥ Favorites" : GENRE_LABELS[g] || g;
      b.addEventListener("click", () => { menuGenre = g; query = ""; els.search.value = ""; renderMenuTabs(); renderMenu(); });
      els.menuTabs.appendChild(b);
    });
  }

  function renderMenu() {
    els.menuList.innerHTML = "";
    const results = searchResults();
    const searching = norm(query) !== "";
    els.searchCount.textContent = !searching ? "" :
      results.length === 0 ? "No matches" :
      results.length === 1 ? "1 match · press Enter to order" : `${results.length} matches`;
    if (!results.length) {
      const li = document.createElement("li");
      li.className = "menu-empty";
      li.textContent = searching ? (searchBy === "all" ? "No matches. Try an artist, a song title or part of one." :
        `No ${searchBy} matches. Try part of the name, or switch to All.`) : "Nothing here yet.";
      els.menuList.appendChild(li);
      return;
    }
    results.forEach((v) => {
        const li = document.createElement("li");
        if (current && !current.mystery && current.video.id === v.id) li.className = "playing";
        const b = document.createElement("button");
        b.type = "button";
        b.title = `Dial ${v.code}`;
        const code = document.createElement("span");
        code.className = "m-code";
        code.textContent = v.code;
        const meta = document.createElement("div");
        meta.className = "m-meta";
        const a = document.createElement("div");
        a.className = "m-artist";
        a.textContent = v.artist || (v.genre === "custom" ? "Viewer pick" : "");
        const t = document.createElement("div");
        t.textContent = (v.title || v.id) + (FACTS[v.code] ? " 💬" : "");
        meta.append(a, t);
        b.append(code, meta);
        b.addEventListener("click", () => dialCode(v.code));
        li.appendChild(b);
        const heart = document.createElement("button");
        heart.type = "button";
        heart.className = "m-fav";
        heart.textContent = "♥";
        heart.setAttribute("aria-pressed", String(favs.has(v.id)));
        heart.setAttribute("aria-label", `Favorite: ${videoLabel(v) || v.id}`);
        heart.addEventListener("click", () => {
          toggleFav(v);
          heart.setAttribute("aria-pressed", String(favs.has(v.id)));
        });
        li.appendChild(heart);
        els.menuList.appendChild(li);
      });
  }

  function renderTicker() {
    const items = catalog()
      .slice()
      .sort((a, b) => a.code.localeCompare(b.code))
      .map((v) => `<b>${v.code}</b> ${escapeHtml((v.artist || "VIEWER PICK").toUpperCase())} · ${escapeHtml(v.title || v.id)}`);
    els.tickerText.innerHTML = items.join("&nbsp;&nbsp;★&nbsp;&nbsp;");
    els.tickerText.style.setProperty("--ticker-duration", `${Math.max(40, items.length * 4)}s`);
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  }

  // ---------- shareable links ----------
  // ?code=1523 plays a built-in video; ?v=<YouTube id> plays any video (used for ones a viewer
  // added, since their 99xx codes only exist in their own browser).

  function videoLabel(v) {
    return [v.artist, v.title].filter(Boolean).join(" – ");
  }

  function shareUrl(video) {
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    if (window.VIDEO_POOL.some((v) => v.id === video.id)) url.searchParams.set("code", video.code);
    else url.searchParams.set("v", video.id);
    return url.toString();
  }

  // A link someone sent us: queue its video first and tell the viewer it's waiting.
  function loadSharedLink() {
    let params;
    try { params = new URLSearchParams(location.search); } catch (e) { return; }
    const code = params.get("code");
    const vid = params.get("v");
    if (!code && !vid) return;
    let video = code ? byCode(code) : null;
    if (!video && vid && /^[\w-]{11}$/.test(vid)) {
      video = catalog().find((v) => v.id === vid) || { code: "----", id: vid, title: "", artist: "", genre: "custom" };
    }
    try { history.replaceState(null, "", location.pathname); } catch (e) { /* ignore */ }
    if (!video) {
      setLcd(null, "LINK CODE NOT FOUND");
      resetLcdSoon();
      return;
    }
    queue = queue.filter((q) => q.video.id !== video.id);
    queue.unshift({ video, from: "A FRIEND", mine: true, shared: true });
    const label = videoLabel(video);
    els.linkNote.textContent = label
      ? `📼 A friend sent you “${label}”`
      : "📼 A friend sent you a video";
    els.linkNote.hidden = false;
    setLcd(null, "A FRIEND SENT A VIDEO");
  }

  async function copyText(text) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) { /* fall through to the old way */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.setAttribute("readonly", "");
      ta.style.cssText = "position:fixed;top:0;left:0;opacity:0";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  }

  async function shareCurrent() {
    if (!poweredOn || !current) {
      setLcd(null, "TURN ON THE TV FIRST", true);
      resetLcdSoon();
      return;
    }
    if (current.mystery) {
      setLcd(null, "GUESS IT FIRST!", true);
      resetLcdSoon();
      return;
    }
    const v = current.video;
    const url = shareUrl(v);
    // On phones, open the native share sheet; elsewhere copy the link.
    if (navigator.share && window.matchMedia && window.matchMedia("(pointer: coarse)").matches) {
      try {
        await navigator.share({ title: "The Video Box", text: `Watch ${videoLabel(v) || "this"} on The Video Box`, url });
        return;
      } catch (e) {
        if (e && e.name === "AbortError") return;
      }
    }
    if (await copyText(url)) {
      showOsd("LINK COPIED", v.code === "----" ? "" : `#${v.code}`);
      setLcd(null, "LINK COPIED!", true);
    } else {
      window.prompt("Copy this link:", url);
    }
    resetLcdSoon();
  }

  // ---------- favorites and "What was that?" ----------

  function toggleFav(v) {
    if (favs.has(v.id)) favs.delete(v.id); else favs.add(v.id);
    saveList(FAVS_KEY, favs);
    renderFavButton();
    renderMenuTabs();
    if (menuGenre === "favs" || !favs.size) renderMenu();
    if (mode === "favs") {
      if (favs.size) resetUpcoming(); else setMode("all");
    }
  }

  function favCurrent() {
    if (!poweredOn || !current || current.mystery) {
      setLcd(null, current && current.mystery ? "GUESS IT FIRST!" : "TURN ON THE TV FIRST", true);
    } else {
      toggleFav(current.video);
      renderMenu(); // its heart in the menu
      setLcd(null, favs.has(current.video.id) ? "♥ ADDED TO FAVORITES" : "REMOVED FROM FAVORITES", true);
    }
    resetLcdSoon();
  }

  function renderFavButton() {
    els.fav.setAttribute("aria-pressed", String(!!current && !current.mystery && favs.has(current.video.id)));
  }

  function addHistory(v) {
    played = [v.id].concat(played.filter((id) => id !== v.id)).slice(0, HISTORY_MAX);
    saveList(HISTORY_KEY, played);
    renderHistory();
  }

  function renderHistory() {
    const all = new Map(catalog().map((v) => [v.id, v]));
    els.historyList.innerHTML = "";
    played.map((id) => all.get(id)).filter(Boolean).forEach((v) => {
      const li = document.createElement("li");
      const code = document.createElement("span");
      code.className = "q-code";
      code.textContent = v.code;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "h-again";
      b.title = `Dial ${v.code} to see it again`;
      b.textContent = videoLabel(v) || v.id;
      b.addEventListener("click", () => dialCode(v.code));
      li.append(code, b);
      els.historyList.appendChild(li);
    });
  }

  // ---------- Pop Facts ----------
  // Bubbles are timed off the video's own clock, so pausing or an ad doesn't use them up.

  const FACT_FIRST_S = 14;      // after the title card has gone
  const FACT_GAP_MIN_S = 16;
  const FACT_GAP_MAX_S = 45;
  const FACT_SPOTS = ["spot-a", "spot-b", "spot-c"];
  let factsOn = loadFactsOn();
  let factPlan = null;          // [{ at, tag, text }] for the current video
  let factHide = 0;
  let factSpot = 0;

  function loadFactsOn() {
    try { return localStorage.getItem(FACTS_KEY) !== "off"; } catch (e) { return true; }
  }

  // The video's own facts, then the artist's, then where to find more of them on the menu.
  function factsFor(v) {
    if (v.genre === "karaoke") return []; // keep the lyrics clear
    const list = (FACTS[v.code] || []).map((text) => ({ tag: "POP FACT", text }));
    (ARTIST_FACTS[v.artist] || []).forEach((text) => list.push({ tag: "THE ARTIST", text }));
    const more = v.artist ? catalog().filter((x) => x.artist === v.artist && x.id !== v.id && x.title !== v.title && x.genre !== "karaoke" && !broken.has(x.id)) : [];
    if (more.length) {
      const m = pick(more);
      list.push({ tag: "MORE LIKE THIS", text: `Want more ${v.artist}? Dial ${m.code} for "${m.title}".` });
    }
    // on the year and birthday channels, every other bubble is about the year itself
    const year = activeBlock().id === "year" ? theYear : activeBlock().id === "birthday" ? YEAR_OF[v.code] : 0;
    if (year) {
      const news = shuffle((YEAR_FACTS[year] || []).slice()).slice(0, 3);
      news.forEach((text, i) => list.splice(Math.min(i * 2, list.length), 0, { tag: `IN ${year}`, text }));
    }
    return list;
  }

  function hideFact() {
    clearTimeout(factHide);
    els.fact.classList.remove("show");
  }

  function resetFacts() {
    factPlan = null;
    hideFact();
  }

  function showFact(f) {
    els.factTag.textContent = f.tag;
    els.factText.textContent = f.text;
    els.fact.classList.remove("show", ...FACT_SPOTS);
    void els.fact.offsetWidth; // restart the animation
    els.fact.classList.add("show", FACT_SPOTS[factSpot++ % FACT_SPOTS.length]);
    blip();
    clearTimeout(factHide);
    factHide = setTimeout(hideFact, 5000 + f.text.length * 45); // longer facts stay up longer
  }

  function factTick() {
    if (party || !factsOn || !poweredOn || !current || current.mystery || !playerReady) return;
    if (player.getPlayerState() !== YT.PlayerState.PLAYING) return;
    const dur = player.getDuration();
    const now = player.getCurrentTime();
    if (!dur) return;
    if (!factPlan) {
      const list = factsFor(current.video);
      const gap = Math.min(FACT_GAP_MAX_S, Math.max(FACT_GAP_MIN_S, (dur - FACT_FIRST_S - 15) / Math.max(1, list.length)));
      factPlan = list.map((f, i) => ({ ...f, at: FACT_FIRST_S + i * gap }));
    }
    // if you jump ahead, show only the latest one that's due
    let due = null;
    while (factPlan.length && factPlan[0].at <= now) due = factPlan.shift();
    if (due) showFact(due);
  }
  setInterval(factTick, 500);

  function toggleFacts() {
    factsOn = !factsOn;
    try { localStorage.setItem(FACTS_KEY, factsOn ? "on" : "off"); } catch (e) { /* ignore */ }
    if (!factsOn) hideFact();
    renderToggles();
    showOsd("FACTS", factsOn ? "ON" : "OFF");
  }

  function renderToggles() {
    els.factsToggle.setAttribute("aria-pressed", String(factsOn));
    els.quizToggle.setAttribute("aria-pressed", String(quizOn));
  }

  // ---------- Name That Video ----------
  // The picture is covered and you guess from the sound. The clock starts when the video does.

  const QUIZ_MS = 20000;
  const QUIZ_START_S = 40;
  let quizOn = false;
  let quizAnswer = null;        // { options, item, started } while a question is open
  let quizTimer = 0;
  let quizScore = { right: 0, asked: 0, streak: 0 };

  // Is this queued item hidden so it doesn't spoil the game?
  function isSecret(q) { return quizOn && q.video.genre !== "karaoke" && !q.mine && !q.guest; }

  function shuffle(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  // The right video and three wrong ones (from the same genre where possible), shuffled.
  function quizOptions(v) {
    const options = [v];
    const consider = (list) => shuffle(list.slice()).forEach((x) => {
      if (options.length < 4 && x.genre !== "karaoke" && x.artist && x.title && !options.some((o) => o.artist === x.artist || norm(o.title) === norm(x.title))) options.push(x);
    });
    consider(catalog().filter((x) => x.genre === v.genre));
    consider(catalog());
    return shuffle(options);
  }

  function startQuiz(item) {
    const options = quizOptions(item.video);
    item.mystery = true;
    quizAnswer = { options, item, started: false };
    els.quizMsg.textContent = "Getting the song ready…";
    els.quiz.classList.remove("peek");
    els.quiz.classList.add("waiting");
    els.quizBar.classList.remove("run");
    els.quizChoices.innerHTML = "";
    options.forEach((o, i) => {
      const b = document.createElement("button");
      b.type = "button";
      const n = document.createElement("b");
      n.textContent = String(i + 1);
      const s = document.createElement("span");
      s.textContent = videoLabel(o);
      b.append(n, s);
      b.addEventListener("click", () => answerQuiz(i));
      els.quizChoices.appendChild(b);
    });
    renderQuizScore();
    els.quiz.hidden = false;
  }

  function startQuizClock() {
    if (!quizAnswer || quizAnswer.started) return;
    quizAnswer.started = true;
    els.quiz.classList.remove("peek", "waiting");
    els.quizMsg.textContent = "Listen up… what's playing?";
    els.quizBar.style.setProperty("--quiz-ms", `${QUIZ_MS}ms`);
    els.quizBar.classList.add("run");
    clearTimeout(quizTimer);
    quizTimer = setTimeout(() => answerQuiz(-1), QUIZ_MS);
  }

  function renderQuizScore() {
    els.quizScore.textContent = `${quizScore.right}/${quizScore.asked}` + (quizScore.streak > 1 ? ` · ${quizScore.streak} IN A ROW` : "");
  }

  // i = the option picked, or -1 when time runs out
  function answerQuiz(i) {
    if (!quizAnswer) return;
    const { options, item } = quizAnswer;
    if (i >= options.length) return;
    quizAnswer = null;
    clearTimeout(quizTimer);
    els.quizBar.classList.remove("run");
    const good = options[i] === item.video;
    quizScore.asked++;
    if (good) { quizScore.right++; quizScore.streak++; } else quizScore.streak = 0;
    renderQuizScore();
    els.quizMsg.textContent = good ? "YES! You got it!" : i === -1 ? "Time's up!" : "Ooh, sorry!";
    [...els.quizChoices.children].forEach((b, k) => {
      b.disabled = true;
      if (options[k] === item.video) b.classList.add("right");
      else if (k === i) b.classList.add("wrong");
    });
    if (good) confirmTone(); else busyTone();
    quizTimer = setTimeout(() => revealQuiz(true), 2200);
  }

  function revealQuiz(rewind) {
    clearTimeout(quizTimer);
    quizAnswer = null;
    els.quiz.hidden = true;
    if (!current || !current.mystery) return;
    current.mystery = false;
    if (rewind && playerReady) { player.seekTo(0, true); player.playVideo(); }
    addHistory(current.video);
    renderNowPlaying();
    renderMenu();
    showLowerThird();
  }

  // Close any open question without scoring it.
  function endQuiz() {
    clearTimeout(quizTimer);
    quizAnswer = null;
    els.quiz.hidden = true;
  }

  function toggleQuiz() {
    if (party) return;
    quizOn = !quizOn;
    renderToggles();
    if (quizOn) {
      quizScore = { right: 0, asked: 0, streak: 0 };
      setLcd(null, "NAME THAT VIDEO!", true);
      resetLcdSoon();
      // the videos already lined up have been on show, so draw new ones
      resetUpcoming();
      if (poweredOn) playNext(); else powerOn();
    } else {
      revealQuiz(true);
      renderQueue();
      showOsd("GAME OVER", `SCORE ${quizScore.right}/${quizScore.asked}`);
    }
  }

  // While a question is open, 1-4 answer it instead of dialing.
  function quizKey(key) {
    if (!quizAnswer || !/^[1-4]$/.test(key)) return false;
    if (!quizAnswer.started) return true; // no song yet
    answerQuiz(Number(key) - 1);
    return true;
  }

  // ---------- Party Quiz (the game itself is in party.js) ----------

  let party = null;
  let joinInfo = null;          // latest { url, room, status } from the phone remote
  let endArmed = 0;             // Back has to be pressed twice to end a game

  function partyBusy() {
    if (!party || !party.running()) return false;
    setLcd(null, "QUIZ IN PROGRESS", true);
    resetLcdSoon();
    return true;
  }

  // Three wrong years near the right one, in order. At least two years apart, since a hit can straddle two.
  function yearOptions(y) {
    const years = [y];
    const last = new Date().getFullYear();
    shuffle([-9, -8, -7, -6, -5, -4, -3, -2, 2, 3, 4, 5, 6, 7, 8, 9]).forEach((d) => {
      const x = y + d;
      if (years.length < 4 && x <= last && years.every((o) => Math.abs(o - x) >= 2)) years.push(x);
    });
    return years.sort((a, b) => a - b);
  }

  // Every third question is "what year?", unless the channel gives the year away.
  function drawQuestion(used, n) {
    const fits = (v) => v.genre !== "karaoke" && v.artist && v.title && !used.has(v.id) && !broken.has(v.id);
    let pool = blockPool().filter(fits);
    if (!pool.length) pool = catalog().filter(fits);
    const dated = n % 3 === 0 && mode !== "year" ? pool.filter((v) => YEAR_OF[v.code]) : [];
    if (dated.length) {
      const v = pick(dated);
      const years = yearOptions(YEAR_OF[v.code]);
      return { video: v, label: `${videoLabel(v)} (${YEAR_OF[v.code]})`, prompt: `What year is this from? ${videoLabel(v)}`, options: years.map(String), answer: years.indexOf(YEAR_OF[v.code]) };
    }
    if (!pool.length) return null;
    const v = pick(pool);
    const options = quizOptions(v);
    return { video: v, label: videoLabel(v), prompt: "What's playing?", options: options.map(videoLabel), answer: options.indexOf(v) };
  }

  // Plays a question's video without touching Coming up, so orders wait until the quiz is over.
  function playPartyVideo(video) {
    resetFacts();
    hideOverlays();
    current = { video, from: "THE PARTY", mystery: true };
    playKey++;
    skipVotes.clear();
    burstStatic();
    if (playerReady) loadCurrent();
    renderNowPlaying();
    renderMenu();
  }

  function hideOverlays() {
    delete els.lowerThird.dataset.shownFor;
    els.lowerThird.classList.remove("show");
    els.bumper.classList.remove("show");
  }

  function openParty() {
    if (party || !window.VBParty) return;
    if (quizOn) toggleQuiz();
    startRemote();
    party = window.VBParty.create($("party"), {
      draw: drawQuestion,
      play: playPartyVideo,
      uncover() {
        if (!current || !current.mystery) return;
        current.mystery = false;
        addHistory(current.video);
        renderNowPlaying();
        renderMenu();
        showLowerThird();
      },
      join: () => joinInfo
        ? { svg: window.VBRemote.qrSvg(joinInfo.url), url: joinInfo.url.replace(/^https?:\/\//, ""), room: joinInfo.room, ready: joinInfo.status === "ready" }
        : { svg: "", url: "", room: "", ready: false },
      channel: () => activeBlock().name,
      waitingText: WAITING_TEXT,
      changed: remoteChanged,
      sound: (s) => (s === "right" ? confirmTone() : busyTone()),
      closed() {
        const stranded = current && current.mystery;
        party = null;
        remoteChanged();
        if (stranded && poweredOn) playNext(); // stopped mid-question
      },
    });
    if (remoteHost) remoteHost.guests().forEach((g) => party.join(g.pid, g.label));
    if (!poweredOn) powerOn();
    hideOverlays();
    els.osd.classList.remove("show");
    party.open();
    // once the QR panel has finished shifting the page around
    if (!tvMode) setTimeout(() => els.picture.scrollIntoView({ block: "center" }), 60);
  }

  // A phone pressed its quiz button: open the lobby, start, or play again, whichever is next.
  function partyFromPhone() {
    if (!poweredOn) return { ok: false, msg: "Turn on the TV first" };
    if (!party) { openParty(); return { ok: true, msg: "Quiz opened on the TV" }; }
    party.start();
    return null;
  }

  // OK starts (or replays), Back closes. Returns true if the key was for the quiz.
  function partyKey(e) {
    if (!party) return false;
    if (e.key === "Enter" && !e.target.matches("button")) { party.start(); return true; }
    if (!["Escape", "Backspace", "GoBack", "BrowserBack"].includes(e.key) || dialed) return false;
    if (party.running() && Date.now() > endArmed) {
      endArmed = Date.now() + 4000;
      showOsd("END THE QUIZ?", "PRESS BACK AGAIN");
    } else {
      endArmed = 0;
      party.close();
    }
    return true;
  }

  // ---------- keypad ----------

  function setLcd(digits, msg, flash) {
    els.lcdDigits.textContent = digits == null ? formatDialed() : digits;
    els.lcdMsg.textContent = msg;
    if (flash) {
      els.lcd.classList.remove("flash");
      void els.lcd.offsetWidth; // restart animation
      els.lcd.classList.add("flash");
    }
  }

  function formatDialed() {
    return (dialed + "-".repeat(CODE_LEN)).slice(0, CODE_LEN).split("").join(" ");
  }

  function resetLcdSoon() {
    clearTimeout(lcdResetTimer);
    lcdResetTimer = setTimeout(() => { dialed = ""; setLcd(null, "ENTER VIDEO CODE"); }, 2600);
  }

  // A code that's being dialed for you, or is complete and about to connect.
  let pendingCode = "";
  let dialTimers = [];

  function clearPending() {
    dialTimers.forEach(clearTimeout);
    dialTimers = [];
    pendingCode = "";
  }

  // Put a pending code through right away, so starting another one can't garble or lose it.
  function finishPending() {
    if (!pendingCode) return;
    const code = pendingCode;
    clearPending();
    submitCode(code);
  }

  function pressKey(key) {
    if (key === "*") clearPending(); else finishPending();
    pushKey(key);
  }

  function pushKey(key) {
    const btn = els.keypad.querySelector(`[data-key="${CSS.escape(key)}"]`);
    if (btn) {
      btn.classList.add("pressed");
      setTimeout(() => btn.classList.remove("pressed"), 120);
    }
    dtmf(key);
    clearTimeout(lcdResetTimer);

    if (key === "*") {
      dialed = "";
      setLcd(null, "ENTER VIDEO CODE");
      return;
    }
    if (key === "#") {
      const pool = blockPool();
      // skip what's on now or already ordered: those would only get a busy signal
      const taken = new Set(queue.filter((q) => q.mine || q.guest).concat(current || []).map((q) => q.video.id));
      const fresh = pool.filter((v) => !taken.has(v.id));
      if (pool.length) submitCode(pick(fresh.length ? fresh : pool).code);
      return;
    }
    if (dialed.length >= CODE_LEN) dialed = "";
    dialed += key;
    setLcd(null, dialed.length < CODE_LEN ? "KEEP DIALING…" : "CONNECTING…");
    if (dialed.length === CODE_LEN) {
      pendingCode = dialed;
      dialTimers.push(setTimeout(finishPending, 250));
    }
  }

  function dialCode(code) {
    if (code === pendingCode) return; // a double tap
    finishPending();
    dialed = "";
    pendingCode = code;
    dialTimers = code.split("").map((d, i) => setTimeout(() => pushKey(d), i * 140));
  }

  function submitCode(code) {
    dialed = code;
    const video = byCode(code);
    if (!video) {
      setLcd(null, "INVALID CODE", true);
      busyTone();
    } else if (broken.has(video.id)) {
      setLcd(null, "VIDEO UNAVAILABLE", true);
      busyTone();
    } else {
      const res = order(video);
      setLcd(null, res.msg, true);
      if (res.ok) confirmTone(); else busyTone();
    }
    resetLcdSoon();
  }

  // ---------- sounds (Web Audio, no files) ----------

  let audioCtx = null;
  function ctx() {
    if (!audioCtx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      audioCtx = new AC();
    }
    if (audioCtx.state === "suspended") audioCtx.resume();
    return audioCtx;
  }

  function tone(freqs, start, dur, gain = 0.06) {
    const ac = ctx();
    if (!ac) return;
    const t0 = ac.currentTime + start;
    const g = ac.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(gain, t0 + 0.01);
    g.gain.setValueAtTime(gain, t0 + dur - 0.02);
    g.gain.linearRampToValueAtTime(0, t0 + dur);
    g.connect(ac.destination);
    freqs.forEach((f) => {
      const o = ac.createOscillator();
      o.frequency.value = f;
      o.connect(g);
      o.start(t0);
      o.stop(t0 + dur);
    });
  }

  const DTMF = {
    1: [697, 1209], 2: [697, 1336], 3: [697, 1477],
    4: [770, 1209], 5: [770, 1336], 6: [770, 1477],
    7: [852, 1209], 8: [852, 1336], 9: [852, 1477],
    "*": [941, 1209], 0: [941, 1336], "#": [941, 1477],
  };
  function dtmf(key) { if (DTMF[key]) tone(DTMF[key], 0, 0.12); }
  function confirmTone() { tone([880], 0.05, 0.1); tone([1320], 0.18, 0.16); }
  function busyTone() { tone([480, 620], 0.05, 0.25); tone([480, 620], 0.45, 0.25); }

  function blip() { sweep(420, 980, 0.09, 0.035); }

  // A quick falling/rising whistle, like a CRT powering down or up.
  function sweep(from, to, dur, gain) {
    const ac = ctx();
    if (!ac) return;
    const t0 = ac.currentTime;
    const o = ac.createOscillator();
    const g = ac.createGain();
    o.frequency.setValueAtTime(from, t0);
    o.frequency.exponentialRampToValueAtTime(to, t0 + dur);
    g.gain.setValueAtTime(gain, t0);
    g.gain.linearRampToValueAtTime(0, t0 + dur);
    o.connect(g).connect(ac.destination);
    o.start(t0);
    o.stop(t0 + dur);
  }

  function hissSound() {
    const ac = ctx();
    if (!ac) return;
    const len = Math.floor(ac.sampleRate * (STATIC_MS / 1000));
    const buf = ac.createBuffer(1, len, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = Math.random() * 2 - 1;
    const src = ac.createBufferSource();
    src.buffer = buf;
    const g = ac.createGain();
    g.gain.value = 0.035;
    src.connect(g).connect(ac.destination);
    src.start();
  }

  // ---------- YouTube IFrame API ----------

  window.onYouTubeIframeAPIReady = function () {
    player = new YT.Player("player", {
      playerVars: { autoplay: 1, playsinline: 1, rel: 0, modestbranding: 1, iv_load_policy: 3 },
      events: {
        onReady: () => {
          playerReady = true;
          if (current) loadCurrent();
        },
        onStateChange: (e) => {
          if (!poweredOn || !current) return;
          if (e.data === YT.PlayerState.PLAYING) {
            consecutiveErrors = 0;
            els.toggle.textContent = "❚❚";
            fillMissingMetadata();
            if (current.mystery) return; // waitForSound() takes it from here
            if (!els.lowerThird.dataset.shownFor || els.lowerThird.dataset.shownFor !== current.video.id + current.from) {
              els.lowerThird.dataset.shownFor = current.video.id + current.from;
              showLowerThird();
            }
          } else if (e.data === YT.PlayerState.PAUSED) {
            els.toggle.textContent = "▶";
          } else if (e.data === YT.PlayerState.ENDED) {
            if (party && party.running()) party.ended(); else playNext();
          }
        },
        onAutoplayBlocked: () => { if (poweredOn) holdQuiz(current); },
        onError: () => {
          if (!poweredOn) return;
          // 100 = removed/private, 101/150 = embedding disabled, 2/5 = bad id / HTML5 error
          if (current) broken.add(current.video.id);
          queue = queue.filter((q) => !broken.has(q.video.id));
          consecutiveErrors++;
          if (consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
            consecutiveErrors = 0;
            if (party) { current.mystery = false; party.close(); }
            setLcd("- - - -", "SIGNAL LOST · PRESS SKIP");
            return;
          }
          if (party && party.running()) { party.failed(); return; }
          playNext();
        },
      },
    });
  };

  // Custom videos are added by ID only; borrow the title from YouTube once playing.
  function fillMissingMetadata() {
    if (!current || current.video.title) return;
    const data = player.getVideoData && player.getVideoData();
    if (!data || !data.title) return;
    const c = custom.find((x) => x.id === current.video.id);
    current.video.title = data.title;
    current.video.artist = data.author || "";
    if (c) { c.title = current.video.title; c.artist = current.video.artist; saveCustom(); }
    hayCache.clear(); // so search finds it by its new title
    renderMenu();
    renderTicker();
    renderNowPlaying();
  }

  // ---------- wire up ----------

  els.power.addEventListener("click", powerOn);
  els.toggle.addEventListener("click", togglePlay);
  els.shareBtn.addEventListener("click", shareCurrent);
  els.powerToggle.addEventListener("click", () => (poweredOn ? powerOff() : powerOn()));
  els.chUp.addEventListener("click", () => stepChannel(1));
  els.chDown.addEventListener("click", () => stepChannel(-1));
  els.vhsToggle.addEventListener("click", toggleVhs);
  els.skip.addEventListener("click", skip);
  els.factsToggle.addEventListener("click", toggleFacts);
  els.quizToggle.addEventListener("click", toggleQuiz);
  els.fav.addEventListener("click", favCurrent);
  els.yearPick.addEventListener("change", () => setYear(Number(els.yearPick.value)));
  els.yearDown.addEventListener("click", () => stepYear(-1));
  els.yearUp.addEventListener("click", () => stepYear(1));
  els.yearSpin.addEventListener("click", spinYear);
  els.bdayForm.addEventListener("submit", (e) => {
    e.preventDefault();
    startBirthday(els.bdayName.value, Number(els.bdayYear.value));
  });
  els.keypad.addEventListener("click", (e) => {
    const b = e.target.closest("button[data-key]");
    if (b && !quizKey(b.dataset.key)) pressKey(b.dataset.key);
  });

  els.addForm.addEventListener("submit", (e) => {
    e.preventDefault();
    const id = parseVideoId(els.addInput.value);
    if (!id) { els.addStatus.textContent = "That doesn't look like a YouTube link or video ID."; return; }
    const existing = catalog().find((v) => v.id === id);
    if (existing) { els.addStatus.textContent = `Already on the menu: dial ${existing.code}.`; return; }
    const code = nextCustomCode();
    if (!code) { els.addStatus.textContent = "All 100 viewer slots are full!"; return; }
    custom.push({ code, id });
    saveCustom();
    els.addInput.value = "";
    els.addStatus.textContent = `Programmed! Dial ${code} to order it.`;
    renderMenuTabs();
    renderMenu();
    renderTicker();
  });

  els.search.addEventListener("input", () => {
    query = els.search.value;
    renderMenuTabs();
    renderMenu();
  });
  els.searchBy.addEventListener("click", (e) => {
    const picked = e.target.closest("button");
    if (!picked) return;
    searchBy = picked.dataset.by;
    els.searchBy.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === picked)));
    els.search.placeholder = SEARCH_HINTS[searchBy];
    renderMenu();
    els.search.focus();
  });
  els.search.addEventListener("keydown", (e) => {
    if (e.key === "Escape") {
      els.search.value = "";
      query = "";
      renderMenuTabs();
      renderMenu();
      els.search.blur();
    } else if (e.key === "Enter") {
      e.preventDefault();
      const results = searchResults();
      if (results.length === 1) dialCode(results[0].code);
    }
  });

  // ---------- phone remote: guests scan a QR code and add videos to Coming up ----------

  const REMOTE_KEY = "videobox.remote";
  const GUEST_MAX = 3;          // videos one phone may have waiting in line at once
  const GUEST_GAP_MS = 1500;    // minimum time between one phone's requests
  const remoteEls = {
    card: $("remote-card"), start: $("remote-start"), live: $("remote-live"), qr: $("remote-qr"),
    url: $("remote-url"), room: $("remote-room"), count: $("remote-count"), stop: $("remote-stop"), note: $("remote-note"),
  };
  let remoteHost = null;
  const lastGuestReq = {};

  const MYSTERY = { code: "????", artist: "", title: "Mystery video" };

  function remoteState(guest) {
    const brief = (v) => ({ code: v.code, artist: v.artist, title: v.title });
    return {
      quiz: party ? party.stateFor(guest.pid) : null,
      poweredOn,
      // taken: somebody asked for it, as opposed to the channel picking it
      now: !current ? null : current.mystery ? MYSTERY : { ...brief(current.video), taken: !!(current.mine || current.guest) },
      block: activeBlock().name,
      karaoke: mode === "karaoke",
      skip: canVoteSkip() ? { key: playKey, voted: skipVotes.has(guest.pid), ...skipTally() } : null,
      queue: queue.slice(0, 10).map((q) => Object.assign(isSecret(q) ? { ...MYSTERY } : brief(q.video), { guest: !!q.guest, taken: !!(q.mine || q.guest), from: q.mine ? "the host" : q.from })),
    };
  }

  function remoteChanged() { if (remoteHost) remoteHost.broadcast(); }

  // A phone's lasting id, so its limits still hold after it drops and reconnects.
  function phoneId(who) { return who.pid || who.id; }

  function remoteRequest(code, who) {
    const video = byCode(code);
    if (!video || video.genre === "custom") return { ok: false, msg: "Unknown video" };
    if (broken.has(video.id)) return { ok: false, msg: "That video isn't available" };
    const now = Date.now();
    if (now - (lastGuestReq[phoneId(who)] || 0) < GUEST_GAP_MS) return { ok: false, msg: "Slow down a second" };
    if (queue.filter((q) => q.gid === phoneId(who)).length >= GUEST_MAX) return { ok: false, msg: `You have ${GUEST_MAX} videos waiting. Wait for one to play.` };
    lastGuestReq[phoneId(who)] = now;
    const res = order(video, who);
    if (res.ok && video.genre === "karaoke") res.msg = `You're on the list! ${res.msg.replace("Added! ", "")}`;
    return res;
  }

  function remoteStatus(info) {
    joinInfo = info;
    if (party) party.refresh();
    remoteEls.live.hidden = false;
    remoteEls.start.hidden = true;
    remoteEls.url.textContent = info.url.replace(/^https?:\/\//, "");
    remoteEls.room.textContent = info.room;
    remoteEls.count.textContent = `${info.count} phone${info.count === 1 ? "" : "s"} connected`;
    remoteEls.qr.innerHTML = window.VBRemote.qrSvg(info.url);
    remoteEls.note.textContent = info.status === "ready" ? "Scan with your phone camera to pick the next video."
      : info.status === "error" ? "Couldn't start the phone remote (connection library missing)."
      : info.status === "reconnecting" ? "Reconnecting…" : "Starting…";
  }

  function startRemote() {
    if (remoteHost || !window.VBRemote) return;
    try { localStorage.setItem(REMOTE_KEY, "1"); } catch (e) { /* ignore */ }
    remoteHost = window.VBRemote.createHost({
      getState: remoteState,
      onRequest: remoteRequest,
      onStatus: remoteStatus,
      onJoin: (g) => { if (party) party.join(g.pid, g.label); remoteChanged(); },
      onRename: (g) => { if (party) party.rename(g.pid, g.label); },
      onLeave: (g) => { if (party) party.leave(g.pid); if (!checkSkip()) remoteChanged(); },
      onSkipVote: voteSkip,
      onAnswer: (g, key, i) => { if (party) party.answer(g.pid, key, i); },
      onParty: partyFromPhone,
    });
  }

  function stopRemote() {
    if (party) party.close();
    try { localStorage.removeItem(REMOTE_KEY); } catch (e) { /* ignore */ }
    if (remoteHost) remoteHost.stop();
    remoteHost = null;
    joinInfo = null;
    remoteEls.live.hidden = true;
    remoteEls.start.hidden = false;
    remoteEls.qr.innerHTML = "";
    // queued guest picks stay in line; they just stop coming in
  }

  remoteEls.start.addEventListener("click", startRemote);
  remoteEls.stop.addEventListener("click", stopRemote);
  $("party-open").addEventListener("click", openParty);
  els.decadeRow.addEventListener("click", (e) => {
    const b = e.target.closest("button");
    if (!b) return;
    setDecade(b.dataset.decade ? Number(b.dataset.decade) : pick(DECADES.filter((d) => mode !== "decade" || d !== theDecade)));
  });
  $("top-clear").addEventListener("click", clearRequests);

  // ---------- TV mode: big picture, remote-friendly keys, fullscreen, screen kept awake ----------

  const root = document.documentElement;
  const TV_UA = /SmartTV|Tizen|Web0S|WebOS|AFT[A-Z]|GoogleTV|Android TV|CrKey|Roku|HbbTV/i;
  let tvMode = false;
  let wakeLock = null;
  let awakeTimer = 0;
  let helpTimer = 0;

  function showTvHelp() {
    els.tvHelp.classList.add("show");
    clearTimeout(helpTimer);
    helpTimer = setTimeout(() => els.tvHelp.classList.remove("show"), 7000);
  }

  async function holdScreenAwake() {
    try {
      if (tvMode && "wakeLock" in navigator && !wakeLock) {
        wakeLock = await navigator.wakeLock.request("screen");
        wakeLock.addEventListener("release", () => { wakeLock = null; });
      }
    } catch (e) { /* not allowed or not supported: fine */ }
  }

  function setTvMode(on, fromFullscreenExit) {
    if (on === tvMode) return;
    tvMode = on;
    root.classList.toggle("tvmode", on);
    els.tvModeBtn.setAttribute("aria-pressed", String(on));
    if (on) {
      try {
        const p = root.requestFullscreen && root.requestFullscreen();
        if (p && p.catch) p.catch(() => {});
      } catch (e) { /* ignore */ }
      holdScreenAwake();
      startRemote();
      showTvHelp();
      window.scrollTo(0, 0);
      if (!poweredOn) els.power.focus({ preventScroll: true });
    } else {
      clearTimeout(helpTimer);
      els.tvHelp.classList.remove("show");
      if (wakeLock) { wakeLock.release().catch(() => {}); wakeLock = null; }
      if (!fromFullscreenExit && document.fullscreenElement && document.exitFullscreen) document.exitFullscreen().catch(() => {});
    }
  }

  // moving the mouse or touching a key wakes the cursor and the exit button for a few seconds
  function wake() {
    root.classList.add("awake");
    clearTimeout(awakeTimer);
    awakeTimer = setTimeout(() => root.classList.remove("awake"), 3000);
  }
  document.addEventListener("mousemove", wake);
  document.addEventListener("fullscreenchange", () => { if (!document.fullscreenElement && tvMode) setTvMode(false, true); });
  document.addEventListener("visibilitychange", () => { if (!document.hidden) holdScreenAwake(); });
  els.tvModeBtn.addEventListener("click", () => setTvMode(!tvMode));
  els.tvExit.addEventListener("click", () => setTvMode(false));

  // Remote-control keys (a TV remote's D-pad sends arrow keys, OK sends Enter, Back sends Escape/Backspace).
  function tvRemoteKey(e) {
    switch (e.key) {
      case "ArrowUp": case "ChannelUp": stepChannel(1); return true;
      case "ArrowDown": case "ChannelDown": stepChannel(-1); return true;
      case "ArrowRight": case "MediaTrackNext": skip(); return true;
      case "ArrowLeft": if (mode === "year") spinYear(); else showTvHelp(); return true;
      case "Enter": case "MediaPlayPause":
        if (!poweredOn) powerOn(); else togglePlay();
        return true;
      case "Escape": case "Backspace": case "GoBack": case "BrowserBack":
        if (dialed) pressKey("*"); else setTvMode(false);
        return true;
      default: return false;
    }
  }

  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea, select") || e.metaKey || e.ctrlKey || e.altKey) return;
    wake();
    if (partyKey(e)) { e.preventDefault(); return; }
    if (quizKey(e.key)) { e.preventDefault(); return; }
    if (tvMode && !(e.key === "Enter" && e.target.matches("button")) && tvRemoteKey(e)) { e.preventDefault(); return; }
    if (e.key === "t" || e.key === "T") { e.preventDefault(); setTvMode(!tvMode); return; }
    if (e.key === "f" || e.key === "F") { e.preventDefault(); toggleFacts(); return; }
    if (e.key === "g" || e.key === "G") { e.preventDefault(); toggleQuiz(); return; }
    if (e.key === "q" || e.key === "Q") { e.preventDefault(); openParty(); return; }
    if (e.key === "h" || e.key === "H") { e.preventDefault(); favCurrent(); return; }
    if (/^[0-9]$/.test(e.key) || e.key === "#" || e.key === "*") { e.preventDefault(); pressKey(e.key); }
    else if (e.key === "Escape" || e.key === "Backspace") { e.preventDefault(); pressKey("*"); }
    else if (e.key === " " && !e.target.matches("button")) { e.preventDefault(); if (!poweredOn) powerOn(); else togglePlay(); }
    else if (e.key === "s" || e.key === "S") { e.preventDefault(); skip(); }
    else if (e.key === "/") { e.preventDefault(); els.search.focus(); }
    else if (e.key === "]") { e.preventDefault(); stepChannel(1); }
    else if (e.key === "[") { e.preventDefault(); stepChannel(-1); }
    else if (e.key === "l" || e.key === "L") { e.preventDefault(); shareCurrent(); }
    else if (e.key === "p" || e.key === "P") { e.preventDefault(); if (poweredOn) powerOff(); else powerOn(); }
  });

  const startInTv = new URLSearchParams(location.search).get("tv") === "1"; // read before loadSharedLink tidies the URL
  topUpQueue();
  loadSharedLink();
  renderQueue();
  renderGuide();
  applyTv(false);
  renderVhsButton();
  renderToggles();
  renderHistory();
  renderTop();
  renderMenuTabs();
  renderMenu();
  renderTicker();
  try { if (localStorage.getItem(REMOTE_KEY) === "1") startRemote(); } catch (e) { /* ignore */ }
  // TV browsers (and ?tv=1) start in TV mode; fullscreen itself needs a click or key press first
  if (TV_UA.test(navigator.userAgent) || startInTv) {
    tvMode = true;
    root.classList.add("tvmode");
    els.tvModeBtn.setAttribute("aria-pressed", "true");
    startRemote();
    holdScreenAwake();
    els.power.focus({ preventScroll: true });
  }
})();
