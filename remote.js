// Phone remote. The TV (host) opens a PeerJS peer with a short room code and shows a QR code;
// guests open ?remote=ROOM on their phones, search the menu and tap a video to add it to "Coming up".
// Peer-to-peer over WebRTC: the only third party is PeerJS's free signaling broker, used to connect.
(function () {
  "use strict";

  const PREFIX = "videobox-";
  const ROOM_KEY = "videobox.room";
  const NAME_KEY = "videobox.guestname";
  const PID_KEY = "videobox.playerid";
  const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"; // no 0/O/1/I
  const hasPeer = () => !!(window.peerjs && window.peerjs.Peer);

  function newRoom() {
    let r = "";
    for (let i = 0; i < 5; i++) r += ALPHABET[Math.floor(Math.random() * ALPHABET.length)];
    return r;
  }

  function cleanName(n) {
    return String(n || "").replace(/[^\w .'-]/g, "").trim().slice(0, 14);
  }

  function remoteUrl(room) {
    return location.origin + location.pathname + "?remote=" + room;
  }

  // ---------------- host (the TV) ----------------

  // guest.pid is a phone's own lasting id, so a phone that drops and reconnects keeps its quiz score.
  // hooks: getState(guest) -> object sent to that phone, onRequest(code, guest) -> { ok, msg },
  //        onJoin(guest) / onRename(guest) / onLeave(guest),
  //        onAnswer(guest, key, choice) and onParty(guest) -> { ok, msg } for the party quiz,
  //        onSkipVote(guest, key) -> { ok, msg },
  //        onStatus(info) -> UI update { status, room, url, count }
  function createHost(hooks) {
    let room = null;
    try { room = localStorage.getItem(ROOM_KEY); } catch (e) { /* ignore */ }
    if (!room || !/^[A-Z2-9]{5}$/.test(room)) room = newRoom();
    try { localStorage.setItem(ROOM_KEY, room); } catch (e) { /* ignore */ }

    const guests = new Map(); // conn -> { id, label }
    let peer = null;
    let stopped = false;
    let status = "starting";
    let nextGuest = 1;
    let sendTimer = 0;
    let retryTimer = 0;
    let idTries = 0;

    function report() {
      hooks.onStatus({ status, room, url: remoteUrl(room), count: guests.size });
    }

    function sendTo(conn) {
      const guest = guests.get(conn);
      if (!guest || !guest.pid) return; // hasn't said hello yet
      try { if (conn.open) conn.send(Object.assign({ t: "state", room }, hooks.getState(guest))); } catch (e) { /* ignore */ }
    }

    function broadcast() {
      clearTimeout(sendTimer);
      sendTimer = setTimeout(() => guests.forEach((_, conn) => sendTo(conn)), 150);
    }

    function onConnection(conn) {
      const guest = { id: "g" + nextGuest, label: "Phone " + nextGuest };
      nextGuest++;
      conn.on("open", () => { guests.set(conn, guest); report(); sendTo(conn); });
      conn.on("data", (msg) => {
        if (!msg || typeof msg !== "object") return;
        if (msg.t === "hello") {
          const n = cleanName(msg.name);
          if (n) guest.label = n;
          if (!guest.pid) {
            guest.pid = /^[a-z0-9]{8,32}$/.test(msg.pid) ? msg.pid : guest.id;
            guests.set(conn, guest); // "open" normally did this already
            hooks.onJoin(guest);
          } else hooks.onRename(guest);
          sendTo(conn);
        } else if (msg.t === "ans") {
          if (guest.pid) hooks.onAnswer(guest, msg.key, msg.i);
        } else if (msg.t === "skip") {
          if (!guest.pid) return;
          const res = hooks.onSkipVote(guest, msg.key);
          try { conn.send({ t: "ack", ok: !!res.ok, msg: res.msg }); } catch (e) { /* ignore */ }
        } else if (msg.t === "party") {
          const res = hooks.onParty(guest);
          if (res) { try { conn.send({ t: "ack", ok: !!res.ok, msg: res.msg }); } catch (e) { /* ignore */ } }
        } else if (msg.t === "req") {
          const n = cleanName(msg.name);
          if (n) guest.label = n;
          let res;
          try { res = hooks.onRequest(String(msg.code || "").slice(0, 8), guest); } catch (e) { res = { ok: false, msg: "Something went wrong" }; }
          try { conn.send({ t: "ack", ok: !!res.ok, msg: res.msg, code: msg.code }); } catch (e) { /* ignore */ }
        }
      });
      const gone = () => { if (guests.delete(conn)) { report(); if (guest.pid) hooks.onLeave(guest); } };
      conn.on("close", gone);
      conn.on("error", gone);
    }

    function open() {
      if (stopped) return;
      if (!hasPeer()) { status = "error"; report(); return; }
      status = "starting";
      report();
      peer = new window.peerjs.Peer(PREFIX + room, { debug: 0 });
      peer.on("open", () => { status = "ready"; idTries = 0; report(); });
      peer.on("connection", onConnection);
      peer.on("disconnected", () => {
        if (stopped) return;
        status = "reconnecting"; report();
        clearTimeout(retryTimer);
        retryTimer = setTimeout(() => { try { peer.reconnect(); } catch (e) { /* ignore */ } }, 2000);
      });
      peer.on("error", (err) => {
        if (stopped) return;
        if (err && err.type === "unavailable-id" && idTries < 5) {
          // that room is still registered (e.g. an old tab): take a fresh one
          idTries++;
          room = newRoom();
          try { localStorage.setItem(ROOM_KEY, room); } catch (e) { /* ignore */ }
          try { peer.destroy(); } catch (e) { /* ignore */ }
          open();
        } else if (err && (err.type === "network" || err.type === "server-error" || err.type === "socket-error" || err.type === "socket-closed")) {
          status = "reconnecting"; report();
          clearTimeout(retryTimer);
          retryTimer = setTimeout(() => { if (peer && peer.disconnected) { try { peer.reconnect(); } catch (e) { /* ignore */ } } }, 4000);
        }
      });
    }

    open();
    return {
      broadcast,
      guests: () => [...guests.values()].filter((g) => g.pid),
      stop() {
        stopped = true;
        clearTimeout(sendTimer);
        clearTimeout(retryTimer);
        guests.forEach((_, c) => { try { c.close(); } catch (e) { /* ignore */ } });
        guests.clear();
        try { peer && peer.destroy(); } catch (e) { /* ignore */ }
      },
    };
  }

  // QR code as an inline SVG string (black on white, with a quiet zone)
  function qrSvg(text) {
    if (typeof window.qrcode !== "function") return "";
    const qr = window.qrcode(0, "M");
    qr.addData(text);
    qr.make();
    return qr.createSvgTag({ cellSize: 4, margin: 3, scalable: true });
  }

  // ---------------- guest (a phone) ----------------

  function startGuest(room) {
    document.documentElement.classList.add("guest");
    const catalog = (window.VIDEO_POOL || []).slice();
    const byCode = new Map(catalog.map((v) => [v.code, v]));
    const norm = (s) => String(s || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();
    const squash = (s) => `${s} ${s.replace(/ /g, "")}`; // so "acdc" finds "AC/DC"
    const hay = {
      all: new Map(catalog.map((v) => [v.code, squash(norm(`${v.code} ${v.artist} ${v.title} ${v.genre}`))])),
      song: new Map(catalog.map((v) => [v.code, squash(norm(v.title))])),
      artist: new Map(catalog.map((v) => [v.code, squash(norm(v.artist))])),
    };
    let searchBy = "all";

    const root = document.createElement("main");
    root.id = "guest-root";
    root.className = "guest-root";
    root.innerHTML = `
      <header class="g-head">
        <div class="g-logo"><small>THE</small>VIDEO<b>BOX</b></div>
        <div id="g-status" class="g-status">Connecting…</div>
      </header>
      <section id="g-quiz" class="g-card g-quiz" hidden></section>
      <section class="g-card g-namecard">
        <label class="g-label" for="g-name">YOUR NAME (SHOWN ON THE TV)</label>
        <input id="g-name" class="g-input" maxlength="14" placeholder="Optional" autocomplete="nickname">
      </section>
      <section class="g-card">
        <div class="g-label">NOW PLAYING</div>
        <div id="g-now" class="g-now">–</div>
        <div id="g-block" class="g-block"></div>
        <button id="g-skip" class="g-big g-skip" type="button" hidden>👎 Vote to skip</button>
      </section>
      <section class="g-card">
        <div class="g-label">UP NEXT</div>
        <ol id="g-queue" class="g-queue"></ol>
      </section>
      <section class="g-card">
        <label id="g-pick" class="g-label" for="g-search">PICK A VIDEO</label>
        <input id="g-search" class="g-input" type="search" placeholder="Search artist, song or code…" autocomplete="off">
        <div id="g-by" class="search-by" role="group" aria-label="Search by">
          <button type="button" data-by="all" aria-pressed="true">All</button>
          <button type="button" data-by="song" aria-pressed="false">Song</button>
          <button type="button" data-by="artist" aria-pressed="false">Artist</button>
        </div>
        <ul id="g-results" class="g-results"></ul>
      </section>
      <section class="g-card g-partycard">
        <div class="g-label">🎉 PARTY QUIZ (A SEPARATE GAME)</div>
        <button id="g-party" class="g-big g-partybtn" type="button">Start a party quiz on the TV</button>
      </section>
      <div id="g-toast" class="g-toast" role="status" aria-live="polite"></div>`;
    document.body.appendChild(root);
    const $ = (id) => root.querySelector("#" + id);
    const nameInput = $("g-name");
    try { nameInput.value = localStorage.getItem(NAME_KEY) || ""; } catch (e) { /* ignore */ }

    let pid = "";
    try { pid = localStorage.getItem(PID_KEY) || ""; } catch (e) { /* ignore */ }
    if (!/^[a-z0-9]{8,32}$/.test(pid)) {
      pid = [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, "0")).join("");
      try { localStorage.setItem(PID_KEY, pid); } catch (e) { /* ignore */ }
    }

    let conn = null;
    let peer = null;
    let toastTimer = 0;
    let retryTimer = 0;
    let queuedCodes = new Set();
    let nowCode = "";
    let listed = "";      // what the results list is showing

    function setStatus(text, ok) {
      const el = $("g-status");
      el.textContent = text;
      el.classList.toggle("ok", !!ok);
    }

    function toast(text, ok) {
      const el = $("g-toast");
      el.textContent = text;
      el.className = "g-toast show" + (ok ? " ok" : " bad");
      clearTimeout(toastTimer);
      toastTimer = setTimeout(() => el.classList.remove("show"), 2600);
    }

    function label(v) { return [v.artist, v.title].filter(Boolean).join(" – "); }

    // ---- party quiz ----
    let singing = false;  // the TV is on the karaoke channel
    let quizKey = -1;     // the question on screen
    let sent = -1;        // the answer we've tapped, before the TV confirms it
    let drawn = "";       // what's on screen, so buttons aren't swapped out mid-tap when others answer

    function send(msg) {
      if (!conn || !conn.open) { toast("Not connected to the TV yet", false); return false; }
      conn.send(msg);
      return true;
    }

    function add(parent, tag, cls, text) {
      const e = document.createElement(tag);
      e.className = cls;
      if (text != null) e.textContent = text;
      parent.appendChild(e);
      return e;
    }

    function bigButton(parent, text) {
      const b = add(parent, "button", "g-big", text);
      b.type = "button";
      b.addEventListener("click", () => send({ t: "party" }));
    }

    function renderQuiz(z) {
      const box = $("g-quiz");
      const look = JSON.stringify(z ? { ...z, left: 0, players: z.phase === "lobby" ? z.players : 0 } : null);
      if (look === drawn) return;
      drawn = look;
      box.hidden = !z;
      document.documentElement.classList.toggle("quizzing", !!z);
      document.documentElement.classList.toggle("quiz-lobby", !!z && z.phase === "lobby");
      box.innerHTML = "";
      if (!z) return;
      const you = z.you || { score: 0, choice: -1, place: "", of: 0 };
      if (z.phase === "lobby") {
        add(box, "div", "gq-title", "You're in!");
        add(box, "p", "gq-text", `${z.players} player${z.players === 1 ? "" : "s"} so far. ${z.total} questions: the faster you're right, the more you score.`);
        bigButton(box, "Everyone's here: start!");
        return;
      }
      if (z.phase === "final") {
        add(box, "div", "gq-title", you.rank === 1 && you.score ? "🏆 You won!" : `You came ${you.place}`);
        add(box, "p", "gq-text", `${you.score} points`);
        const ol = add(box, "ol", "gq-board");
        (z.top || []).forEach((p) => { const li = add(ol, "li", ""); add(li, "span", "", p.name); add(li, "b", "", String(p.score)); });
        bigButton(box, "Play again");
        return;
      }
      add(box, "div", "g-label", `QUESTION ${z.n} OF ${z.total} · ${you.score} POINTS`);
      if (z.phase === "watch") {
        add(box, "div", "gq-title", you.gain ? `✓ +${you.gain}` : "✗ No points");
        add(box, "p", "gq-text", `You're ${you.place} of ${you.of}. Next question soon…`);
        return;
      }
      if (z.key !== quizKey) { quizKey = z.key; sent = -1; }
      const choice = you.choice !== -1 ? you.choice : sent;
      const over = z.phase === "reveal";
      add(box, "div", "gq-title", over ? (you.gain ? `✓ +${you.gain}` : you.choice === -1 ? "Time's up!" : "✗ Not this time")
        : !z.ready ? "Get ready…" : choice !== -1 ? "Locked in!" : z.prompt);
      if (!over) {
        const bar = add(box, "div", "gq-bar");
        const fill = add(bar, "i", z.ready ? "run" : "");
        fill.style.animationDuration = `${z.ms}ms`;
        fill.style.animationDelay = `${z.left - z.ms}ms`;
      }
      z.options.forEach((text, i) => {
        const b = add(box, "button", `gq-opt c${i + 1}`);
        b.type = "button";
        add(b, "b", "", String(i + 1));
        add(b, "span", "", text);
        b.disabled = over || !z.ready || choice !== -1;
        if (over ? i === z.answer : i === choice) b.classList.add("on");
        b.addEventListener("click", () => {
          if (sent !== -1 || !send({ t: "ans", key: z.key, i })) return;
          sent = i;
          box.querySelectorAll(".gq-opt").forEach((o) => { o.disabled = true; });
          b.classList.add("on");
          box.querySelector(".gq-title").textContent = "Locked in!";
        });
      });
    }

    let skipKey = 0;
    function renderState(s) {
      renderQuiz(s.quiz);
      const k = s.skip;
      const skipBtn = $("g-skip");
      skipBtn.hidden = !k;
      if (k) {
        skipKey = k.key;
        skipBtn.disabled = k.voted;
        skipBtn.textContent = `👎 ${k.voted ? "Voted to skip" : "Vote to skip"} (${k.votes}/${k.need})`;
      }
      $("g-now").textContent = s.now ? `#${s.now.code}  ${label(s.now)}` : (s.poweredOn === false ? "The TV is off" : "–");
      $("g-block").textContent = s.block || "";
      const ol = $("g-queue");
      ol.innerHTML = "";
      (s.queue || []).forEach((q) => {
        const li = document.createElement("li");
        li.innerHTML = `<b></b><span></span><i></i>`;
        li.querySelector("b").textContent = q.code;
        li.querySelector("span").textContent = label(q);
        li.querySelector("i").textContent = q.guest ? "📱 " + q.from : "";
        ol.appendChild(li);
      });
      singing = !!s.karaoke;
      // any song nobody is signed up for can be sung, even if the channel is playing it to itself
      const counts = (q) => !singing || q.taken;
      queuedCodes = new Set((s.queue || []).filter(counts).map((q) => q.code));
      nowCode = s.now && counts(s.now) ? s.now.code : "";
      $("g-pick").textContent = singing ? "🎤 SIGN UP TO SING" : "PICK A VIDEO";
      $("g-search").placeholder = singing ? "Search the karaoke songs…" : "Search artist, song or code…";
      renderResults();
    }

    function renderResults() {
      const tokens = norm($("g-search").value).split(" ").filter(Boolean);
      const ul = $("g-results");
      if (!tokens.length && !singing) {
        listed = "";
        ul.innerHTML = '<li class="g-hint">Type an artist, a song or a 4-digit code.</li>';
        return;
      }
      // karaoke versions show up on the karaoke channel (all of them), or when you ask for them
      const wanted = (v) => singing ? v.genre === "karaoke" : v.genre !== "karaoke" || tokens.includes("karaoke");
      const found = catalog.filter((v) => wanted(v) && tokens.every((t) => hay[searchBy].get(v.code).includes(t))).slice(0, singing ? 100 : 40);
      const stateOf = (v) => v.code === nowCode ? "ON NOW" : queuedCodes.has(v.code) ? "IN LINE" : singing ? "SING" : "ADD";
      // the TV sends news all the time: only redraw when the list changes, so buttons aren't swapped out mid-tap
      const look = found.map((v) => v.code + stateOf(v)).join();
      if (look && look === listed) return;
      listed = look;
      ul.innerHTML = "";
      if (!found.length) { ul.innerHTML = '<li class="g-hint">No matches.</li>'; return; }
      found.forEach((v) => {
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        const state = stateOf(v);
        btn.innerHTML = `<b></b><span></span><em></em>`;
        btn.querySelector("b").textContent = v.code;
        btn.querySelector("span").textContent = label(v);
        btn.querySelector("em").textContent = state;
        btn.disabled = state !== "ADD" && state !== "SING";
        btn.addEventListener("click", () => request(v));
        li.appendChild(btn);
        ul.appendChild(li);
      });
    }

    function request(v) {
      if (!conn || !conn.open) { toast("Not connected to the TV yet", false); return; }
      const name = cleanName(nameInput.value);
      try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* ignore */ }
      conn.send({ t: "req", code: v.code, name });
    }

    function connect() {
      clearTimeout(retryTimer);
      if (!hasPeer()) { setStatus("Can't load the connection library", false); return; }
      setStatus("Connecting…", false);
      const old = peer;
      const me = peer = new window.peerjs.Peer({ debug: 0 });
      // Closing the old connection fires its events; every handler below ignores a peer that's been replaced.
      try { if (old) old.destroy(); } catch (e) { /* ignore */ }
      const retry = (text, ms) => { if (peer !== me) return; setStatus(text, false); clearTimeout(retryTimer); retryTimer = setTimeout(connect, ms); };
      peer.on("open", () => {
        if (peer !== me || (conn && conn.open)) return; // "open" also fires when only the broker link comes back
        conn = me.connect(PREFIX + room, { reliable: true });
        conn.on("open", () => { setStatus("Connected ✓", true); conn.send({ t: "hello", pid, name: cleanName(nameInput.value) }); });
        conn.on("data", (m) => {
          if (!m) return;
          if (m.t === "state") renderState(m);
          else if (m.t === "ack") toast(m.msg || (m.ok ? "Added!" : "Couldn't add that"), m.ok);
        });
        conn.on("close", () => retry("Lost the TV, reconnecting…", 2000));
        conn.on("error", () => retry("Lost the TV, reconnecting…", 2000));
      });
      peer.on("error", (err) => {
        if (conn && conn.open) return; // only the broker had trouble; we're still talking to the TV directly
        if (err && err.type === "peer-unavailable") retry("Can't find that TV. Is TV mode open? Retrying…", 4000);
        else retry("Connection problem, retrying…", 4000);
      });
      peer.on("disconnected", () => {
        setTimeout(() => { if (peer === me) { try { me.reconnect(); } catch (e) { /* ignore */ } } }, 3000);
      });
    }

    nameInput.addEventListener("change", () => {
      const name = cleanName(nameInput.value);
      try { localStorage.setItem(NAME_KEY, name); } catch (e) { /* ignore */ }
      if (conn && conn.open) conn.send({ t: "hello", pid, name });
    });
    $("g-party").addEventListener("click", () => send({ t: "party" }));
    $("g-skip").addEventListener("click", () => send({ t: "skip", key: skipKey }));
    $("g-search").addEventListener("input", renderResults);
    $("g-by").addEventListener("click", (e) => {
      const picked = e.target.closest("button");
      if (!picked) return;
      searchBy = picked.dataset.by;
      $("g-by").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b === picked)));
      renderResults();
    });
    renderResults();
    connect();
  }

  window.VBRemote = { createHost, startGuest, qrSvg, remoteUrl };
})();
