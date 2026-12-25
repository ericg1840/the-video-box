// Party Quiz. The TV plays a mystery video, guests answer on their phones, the quickest right answers
// score the most, and the leaderboard goes up on the TV.
//
// This file holds the game itself: players, scores, timing and what the TV's quiz screen shows. It knows
// nothing about YouTube or the phone connection; app.js passes those in as hooks:
//   draw(used, n)    -> { video, label, prompt, options: [text], answer: index } or null
//   play(video)      start a video with the picture covered
//   uncover()        show the picture
//   join()           -> { svg, url, room, ready } for the lobby
//   channel()        -> name of the channel the questions come from
//   waitingText      shown while YouTube needs a tap before the song will play
//   changed()        something phones should hear about
//   sound("right" | "end")
//   closed()         the quiz is over; go back to normal TV
(function () {
  "use strict";

  const QUESTIONS = 10;
  const ASK_MS = 20000;
  const REVEAL_MS = 7000;
  const WATCH_MS = 14000;
  const FINAL_MS = 60000;
  const STUCK_MS = 45000;       // a video that hasn't started by now gets swapped (ads can take a while)
  const POINTS = 1000;          // for an instant right answer, falling to half at the buzzer

  function el(tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (text != null) e.textContent = text;
    return e;
  }

  function ordinal(n) {
    const t = n % 100;
    return n + (t > 10 && t < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] || "th");
  }

  function create(box, hooks) {
    const players = new Map();  // pid -> { pid, name, score, gain, choice, conns }
    let phase = "lobby";        // lobby, ask, reveal, watch, final
    let n = 0;
    let key = 0;                // unique per question, so a late answer can't count for the next one
    let q = null;
    let startedAt = 0;          // 0 until the video is really playing
    let held = false;           // the player is uncovered, because YouTube wants something
    let used = new Set();
    let timer = 0;
    let closed = false;

    const after = (ms, fn) => { clearTimeout(timer); timer = setTimeout(fn, ms); };
    const here = () => [...players.values()].filter((p) => p.conns > 0);
    // people in the room, plus anyone who scored and then lost their connection
    const board = () => [...players.values()].filter((p) => p.conns > 0 || p.score > 0)
      .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    const rankOf = (p) => 1 + board().filter((x) => x.score > p.score).length;
    const left = () => (startedAt ? Math.max(0, ASK_MS - (Date.now() - startedAt)) : ASK_MS);

    function update() { render(); hooks.changed(); }

    function start() {
      if (closed || (phase !== "lobby" && phase !== "final") || !here().length) return;
      players.forEach((p) => { p.score = 0; p.gain = 0; p.choice = -1; });
      n = 0;
      used = new Set();
      next();
    }

    function next() {
      if (n >= QUESTIONS) { finish(); return; }
      n++;
      ask();
    }

    function ask() {
      q = hooks.draw(used, n);
      if (!q) { finish(); return; }
      used.add(q.video.id);
      key++;
      startedAt = 0;
      held = false;
      phase = "ask";
      players.forEach((p) => { p.choice = -1; p.gain = 0; });
      after(STUCK_MS, ask);
      update();
      hooks.play(q.video);
    }

    // The video has really started: open the answers and run the clock.
    function playing() {
      if (phase !== "ask" || startedAt) return;
      startedAt = Date.now();
      held = false;
      after(ASK_MS, reveal);
      update();
    }

    function hold(on) {
      if (phase !== "ask" || startedAt || held === on) return;
      held = on;
      render();
    }

    function answer(pid, k, i) {
      const p = players.get(pid);
      if (!p || phase !== "ask" || !startedAt || k !== key || p.choice !== -1) return;
      if (!Number.isInteger(i) || i < 0 || i >= q.options.length || !left()) return;
      p.choice = i;
      if (i === q.answer) p.gain = Math.round(POINTS / 2 + (POINTS / 2) * (left() / ASK_MS));
      checkAllIn();
      update();
    }

    function checkAllIn() {
      if (phase === "ask" && startedAt && here().length && here().every((p) => p.choice !== -1)) after(700, reveal);
    }

    function reveal() {
      if (phase !== "ask") return;
      phase = "reveal";
      players.forEach((p) => { p.score += p.gain; });
      hooks.sound([...players.values()].some((p) => p.gain) ? "right" : "end");
      after(REVEAL_MS, watch);
      update();
    }

    function watch() {
      phase = "watch";
      hooks.uncover();
      after(WATCH_MS, next);
      update();
    }

    function finish() {
      phase = "final";
      hooks.uncover();
      hooks.sound("right");
      after(FINAL_MS, close);
      update();
    }

    function close() {
      if (closed) return;
      closed = true;
      clearTimeout(timer);
      box.hidden = true;
      box.innerHTML = "";
      hooks.closed();
    }

    // ---------- phones ----------

    function join(pid, name) {
      const p = players.get(pid);
      if (p) { p.conns++; p.name = name; } else players.set(pid, { pid, name, score: 0, gain: 0, choice: -1, conns: 1 });
      update();
    }

    function rename(pid, name) {
      const p = players.get(pid);
      if (p && p.name !== name) { p.name = name; update(); }
    }

    function leave(pid) {
      const p = players.get(pid);
      if (!p) return;
      p.conns = Math.max(0, p.conns - 1);
      checkAllIn();
      update();
    }

    // What one phone sees. The right answer is only sent once the question is over.
    function stateFor(pid) {
      const p = players.get(pid);
      const open = phase === "ask";
      const s = { phase, n, total: QUESTIONS, players: here().length };
      if (p) s.you = { name: p.name, score: p.score, rank: rankOf(p), place: ordinal(rankOf(p)), of: board().length, choice: p.choice };
      if (open || phase === "reveal") Object.assign(s, { key, prompt: q.prompt, options: q.options, ready: !!startedAt, left: left(), ms: ASK_MS });
      if (phase === "reveal" || phase === "watch") {
        s.answer = q.answer;
        s.label = q.label;
        if (p) s.you.gain = p.gain;
      }
      if (phase === "final") s.top = board().slice(0, 5).map((x) => ({ name: x.name, score: x.score }));
      return s;
    }

    // ---------- the TV's screen ----------

    function leaderboard(max, gains) {
      const ol = el("ol", "p-board");
      board().slice(0, max).forEach((p) => {
        const li = el("li");
        li.append(el("b", "", String(rankOf(p))), el("span", "", p.name));
        if (gains && p.gain) li.append(el("i", "", `+${p.gain}`));
        li.append(el("em", "", String(p.score)));
        ol.append(li);
      });
      return ol;
    }

    function button(text, fn, primary) {
      const b = el("button", primary ? "p-btn primary" : "p-btn", text);
      b.type = "button";
      b.addEventListener("click", fn);
      return b;
    }

    function render() {
      if (closed) return;
      const hadFocus = box.contains(document.activeElement);
      box.hidden = false;
      box.className = `party p-${phase}`;
      box.innerHTML = "";
      ({ lobby: drawLobby, ask: drawQuestion, reveal: drawQuestion, watch: drawWatch, final: drawFinal })[phase]();
      if (hadFocus) { const b = box.querySelector(".p-btn.primary:not(:disabled)"); if (b) b.focus({ preventScroll: true }); }
    }

    function drawLobby() {
      const j = hooks.join();
      const row = el("div", "p-row");
      const qr = el("div", "p-qr");
      qr.innerHTML = j.svg; // made by our own QR library
      const info = el("div", "p-info");
      info.append(el("div", "p-step", j.ready ? "Scan to play on your phone" : "Setting up the room…"));
      info.append(el("div", "p-url", j.url), el("div", "p-room", `ROOM ${j.room}`));
      info.append(el("div", "p-sub", `${QUESTIONS} questions from ${hooks.channel()}`));
      row.append(qr, info);
      const list = el("div", "p-players");
      here().forEach((p) => list.append(el("span", "", p.name)));
      if (!here().length) list.append(el("i", "", "Waiting for players…"));
      const start_ = button(here().length ? "START THE QUIZ" : "NEED AT LEAST 1 PLAYER", start, true);
      start_.disabled = !here().length;
      const btns = el("div", "p-btns");
      btns.append(start_, button("Close", close));
      box.append(el("div", "p-title", "PARTY QUIZ"), row, list, btns);
    }

    function drawQuestion() {
      if (held) {
        box.classList.add("peek");
        box.append(el("p", "p-prompt", hooks.waitingText));
        return;
      }
      const over = phase === "reveal";
      const head = el("div", "p-head");
      head.append(el("span", "", `QUESTION ${n} OF ${QUESTIONS}`));
      head.append(el("span", "p-count", `${here().filter((p) => p.choice !== -1).length}/${here().length} ANSWERED`));
      box.append(head);
      if (!over) {
        const bar = el("div", "p-bar");
        const fill = el("i");
        if (startedAt) { // re-drawn on every answer, so pick the animation up where it was
          fill.style.animationDuration = `${ASK_MS}ms`;
          fill.style.animationDelay = `${left() - ASK_MS}ms`;
          fill.className = "run";
        }
        bar.append(fill);
        box.append(bar);
      }
      box.append(el("p", "p-prompt", over ? q.label : startedAt ? q.prompt : "Get ready…"));
      const grid = el("div", "p-options");
      q.options.forEach((text, i) => {
        const o = el("div", `p-opt c${i + 1}`);
        if (over) o.classList.add(i === q.answer ? "right" : "wrong");
        o.append(el("b", "", String(i + 1)), el("span", "", text));
        if (over) {
          const got = [...players.values()].filter((p) => p.choice === i).length;
          if (got) o.append(el("em", "", `×${got}`));
        }
        grid.append(o);
      });
      box.append(grid);
      if (over) box.append(leaderboard(4, true));
    }

    function drawWatch() {
      box.append(el("div", "p-mini", n >= QUESTIONS ? "FINAL SCORES COMING UP" : "TOP OF THE BOX"), leaderboard(3));
    }

    function drawFinal() {
      const all = board();
      const best = all.length ? all[0].score : 0;
      const winners = all.filter((p) => p.score === best && best > 0).map((p) => p.name);
      const text = !winners.length ? "NOBODY SCORED!" : winners.length > 1 ? `IT'S A TIE: ${winners.join(" & ")}` : `${winners[0]} WINS!`;
      const again = button("PLAY AGAIN", start, true);
      again.disabled = !here().length;
      const btns = el("div", "p-btns");
      btns.append(again, button("Back to TV", close));
      box.append(el("div", "p-title", text), leaderboard(5), btns);
    }

    return {
      open() { update(); const b = box.querySelector(".p-btn"); if (b) b.focus({ preventScroll: true }); },
      start, close, join, rename, leave, answer, stateFor, playing, hold,
      refresh() { if (phase === "lobby") render(); },
      // true while questions are being played (not in the lobby or on the final screen)
      running: () => phase === "ask" || phase === "reveal" || phase === "watch",
      asking: () => phase === "ask" || phase === "reveal",
      // skip button: a new question instead of this one, or straight on to the next
      skip() { if (phase === "ask") ask(); else if (phase === "watch") next(); },
      failed() { if (phase === "ask") ask(); else if (phase === "watch") next(); },
      ended() { if (phase === "watch") next(); },
    };
  }

  window.VBParty = { create };
})();
