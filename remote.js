// Phone remote. The TV (host) opens a PeerJS peer with a short room code and shows a QR code;
// guests open ?remote=ROOM on their phones, search the menu and tap a video to add it to "Coming up".
// Peer-to-peer over WebRTC: the only third party is PeerJS's free signaling broker, used to connect.
(function () {
  "use strict";

  const PREFIX = "videobox-";
  const ROOM_KEY = "videobox.room";
  const NAME_KEY = "videobox.guestname";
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

  // hooks: getState() -> object sent to phones, onRequest(code, guest) -> { ok, msg },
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
      try { if (conn.open) conn.send(Object.assign({ t: "state", room }, hooks.getState())); } catch (e) { /* ignore */ }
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
          sendTo(conn);
        } else if (msg.t === "req") {
          const n = cleanName(msg.name);
          if (n) guest.label = n;
          let res;
          try { res = hooks.onRequest(String(msg.code || "").slice(0, 8), guest); } catch (e) { res = { ok: false, msg: "Something went wrong" }; }
          try { conn.send({ t: "ack", ok: !!res.ok, msg: res.msg, code: msg.code }); } catch (e) { /* ignore */ }
        }
      });
      const gone = () => { if (guests.delete(conn)) report(); };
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
    const hay = new Map(catalog.map((v) => [v.code, norm(`${v.code} ${v.artist} ${v.title} ${v.genre}`)]));

    const root = document.createElement("main");
    root.id = "guest-root";
    root.className = "guest-root";
    root.innerHTML = `
      <header class="g-head">
        <div class="g-logo"><small>THE</small>VIDEO<b>BOX</b></div>
        <div id="g-status" class="g-status">Connecting…</div>
      </header>
      <section class="g-card">
        <div class="g-label">NOW PLAYING</div>
        <div id="g-now" class="g-now">–</div>
        <div id="g-block" class="g-block"></div>
      </section>
      <section class="g-card">
        <div class="g-label">UP NEXT</div>
        <ol id="g-queue" class="g-queue"></ol>
      </section>
      <section class="g-card">
        <label class="g-label" for="g-name">YOUR NAME (SHOWN ON THE TV)</label>
        <input id="g-name" class="g-input" maxlength="14" placeholder="Optional" autocomplete="nickname">
        <label class="g-label" for="g-search">PICK A VIDEO</label>
        <input id="g-search" class="g-input" type="search" placeholder="Search artist, song or code…" autocomplete="off">
        <ul id="g-results" class="g-results"></ul>
      </section>
      <div id="g-toast" class="g-toast" role="status" aria-live="polite"></div>`;
    document.body.appendChild(root);
    const $ = (id) => root.querySelector("#" + id);
    const nameInput = $("g-name");
    try { nameInput.value = localStorage.getItem(NAME_KEY) || ""; } catch (e) { /* ignore */ }

    let conn = null;
    let peer = null;
    let toastTimer = 0;
    let retryTimer = 0;
    let queuedCodes = new Set();
    let nowCode = "";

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

    function renderState(s) {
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
      queuedCodes = new Set((s.queue || []).map((q) => q.code));
      nowCode = s.now ? s.now.code : "";
      renderResults();
    }

    function renderResults() {
      const tokens = norm($("g-search").value).split(" ").filter(Boolean);
      const ul = $("g-results");
      ul.innerHTML = "";
      if (!tokens.length) {
        ul.innerHTML = '<li class="g-hint">Type an artist, a song or a 4-digit code.</li>';
        return;
      }
      const found = catalog.filter((v) => tokens.every((t) => hay.get(v.code).includes(t))).slice(0, 40);
      if (!found.length) { ul.innerHTML = '<li class="g-hint">No matches.</li>'; return; }
      found.forEach((v) => {
        const li = document.createElement("li");
        const btn = document.createElement("button");
        btn.type = "button";
        const state = v.code === nowCode ? "ON NOW" : queuedCodes.has(v.code) ? "IN LINE" : "ADD";
        btn.innerHTML = `<b></b><span></span><em></em>`;
        btn.querySelector("b").textContent = v.code;
        btn.querySelector("span").textContent = label(v);
        btn.querySelector("em").textContent = state;
        btn.disabled = state !== "ADD";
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
      try { if (peer) peer.destroy(); } catch (e) { /* ignore */ }
      peer = new window.peerjs.Peer({ debug: 0 });
      const retry = (text, ms) => { setStatus(text, false); clearTimeout(retryTimer); retryTimer = setTimeout(connect, ms); };
      peer.on("open", () => {
        conn = peer.connect(PREFIX + room, { reliable: true });
        conn.on("open", () => { setStatus("Connected ✓", true); conn.send({ t: "hello", name: cleanName(nameInput.value) }); });
        conn.on("data", (m) => {
          if (!m) return;
          if (m.t === "state") renderState(m);
          else if (m.t === "ack") toast(m.msg || (m.ok ? "Added!" : "Couldn't add that"), m.ok);
        });
        conn.on("close", () => retry("Lost the TV, reconnecting…", 2000));
        conn.on("error", () => retry("Lost the TV, reconnecting…", 2000));
      });
      peer.on("error", (err) => {
        if (err && err.type === "peer-unavailable") retry("Can't find that TV. Is TV mode open? Retrying…", 4000);
        else retry("Connection problem, retrying…", 4000);
      });
      peer.on("disconnected", () => { try { peer.reconnect(); } catch (e) { /* ignore */ } });
    }

    $("g-search").addEventListener("input", renderResults);
    renderResults();
    connect();
  }

  window.VBRemote = { createHost, startGuest, qrSvg, remoteUrl };
})();
