# the-video-box

A 90s-style interactive music video channel, inspired by the request-a-video TV
channels of the era: dial a 4-digit code and your video goes in line.

## How it works

- **Turn on the TV** (or just start dialing) and videos start playing in a chunky CRT television.
- **Dial a code** on the phone keypad, or type digits on your keyboard, to order a video.
  Your orders go ahead of the other "callers" in the **Coming up** queue.
- When nobody has ordered anything, phantom viewers from around the country "call in"
  requests, so the channel never stops.
- Each video opens with an on-screen graphic showing its code, artist, title, and where
  the request came from. The current code stays up in the corner.
- Static bursts between videos, DTMF keypad tones, busy signals for bad codes, scanlines,
  and a scrolling ticker of codes along the bottom.
- The **Video menu** lists every code by genre. Click an entry to dial it.
- **Retro TV touches.** The TV has a power button (⏻) that shuts it off like an old CRT: the
  picture collapses to a line, then a dot. CH▲ / CH▼ (or `]` / `[`) step through the programming
  blocks as channels, with a green on-screen "CH 08" display, static and a "NOW ENTERING" card.
  Every block has a channel number (All Hits is CH 03, Totally 80s is CH 08, Grunge is CH 11, ...).
  Now and then a VHS tracking glitch rolls up the picture; the VHS button turns it off (it starts
  off for people who prefer reduced motion).
- **TV sets by decade.** Under the channel guide, pick a TV set: the 90s Videovision (the default),
  a 70s wood-grain console with rotary dials and legs, an 80s black-plastic set with silver trim
  and neon, or a 2000s glossy flat screen on a stand. Each changes the TV, the buttons, the
  on-screen display, the title card and the page background (a speaker grille and retro stripes for
  the 70s, a neon grid and a red LED channel readout for the 80s, a blue glow for the 2000s).
  The default 90s Videovision has a Memphis-style confetti backdrop (triangles, zigzags, squiggles),
  a glassy highlight on the picture tube, and a control panel with speaker slots and colour-edged buttons. "Match the channel" swaps the set to fit the decade of
  the block you're watching (70s, 80s and 2000s have their own sets; everything else uses the 90s
  one). Your choice is remembered, and it all still works with search, dialing and the queue.
- **Shareable links.** The 🔗 button on the TV (or `L`) copies a link to the video that's playing
  (on phones it opens the share sheet). Open `?code=1523` and the video is waiting at the front of
  the queue: the stand-by screen says "A friend sent you ...", you turn on the TV, and it plays
  first, marked "SENT BY A FRIEND". Videos you added yourself are shared as `?v=<YouTube id>`, so the
  link works for anyone even though your 99xx codes only exist in your browser.
- **Pop Facts.** Trivia bubbles about the artist, the song and the video pop up while it plays, timed to the video's own
  clock. Videos marked 💬 in the menu have their own facts (CH 22 plays only those); many others get facts about the artist,
  or a tip for more videos by them. The 💬 button (or `F`) turns the bubbles off. The facts live in `facts.js`.
- **The Year Was…** Pick any year from 1970 to 2025 under the channel guide (or press 🎲 for a random one) and CH 24 plays that
  year's videos, with bubbles about what else was going on: movies, gadgets, sports and TV. In TV mode, ◀ on the remote jumps
  to a random year. "Match the channel" picks a set from the right decade. Title cards show each video's year, and typing a year
  in the menu search finds its videos. Years and year facts live in `years.js`.
- **Birthday mode.** Type a name and the year they were born under the channel guide, and CH 26 plays the hits of their big
  birthdays in order: the year they were born, 10, 13, 16, 18, 21, 30 and so on, two videos each, with a title card for each
  birthday and facts about each year. Works for anyone with a big birthday from 1970 on.
- **Shuffle by decade.** Tap 70s through 2020s (or 🎲 Random) under the channel guide and CH 04 mixes every genre from that
  decade. Tap it again for a fresh mix.
- **Most requested.** The top five videos people have ordered show under Coming up, on this browser. Tap one to order it
  again, or "Start the count over" before a new party.
- **Vote to skip.** Phones connected to the remote get a 👎 button. The video skips when more than half of them vote
  (with one phone, that's one vote). Karaoke singers can't be voted off.
- **More channels.** 90s R&B (CH 06), Rock Singalong (CH 05) and New Wave 80s (CH 10).
- **Karaoke Night (CH 27).** Sing-along versions with lyrics on screen. Guests pick a song on their phones to sign up, or the host
  types a singer's name and orders from the 🎤 Karaoke menu tab. The TV announces who's next and who's singing. Karaoke
  versions stay out of the other channels and the quizzes.
- **Name That Video.** The ❓ button (or `G`) starts a guessing game: the picture is covered, a song plays, and you have
  20 seconds to pick from four answers (tap one or press 1–4). Then the video is revealed from the start. It plays videos from
  whatever channel you're on and hides their names in Coming up and on phone remotes. Videos you or guests order play normally.
- **My Favorites.** Press ♥ on the TV (or `H`), or on any menu entry. Favorites get their own menu tab and channel (CH 99).
- **What was that?** The last 12 videos played are listed under Coming up; click one to order it again.
- **Genre channels.** Hip-hop (CH 16), R&B (17), dance & funk (18), Latin (19), K-pop (20), modern pop (21) and
  Weird & Wonderful (23).
- **Holiday channels.** Four seasonal blocks sit in the channel guide: 🎄 Christmas (CH 25), 🎆 New Year's Eve
  (CH 01), 🎃 Halloween (CH 31) and 💘 Valentine's Hour (CH 02), with their own videos in the 3000s (plus a few
  favourites borrowed from the main menu). When a holiday is in season (Valentine's Feb 1-14, Halloween in
  October, Christmas Dec 1-26, New Year's Dec 27 - Jan 2) its channel is marked ★, is the default until you
  pick something else, and joins Auto-Rotate.
- **Holiday Edition TV set.** A festive set with a blinking string of party lights and its own colours and
  falling decorations for each holiday (snow and green/red for Christmas, gold confetti for New Year's, bats
  and embers for Halloween, hearts for Valentine's). It's in the TV set picker, and "Match the channel" switches
  to it whenever you land on a holiday channel. Motion is switched off for people who prefer reduced motion.
- **TV mode** (📺 button, or `T`) is made for the living-room TV: it goes fullscreen, hides everything but the big
  picture and the dial display with the Coming up list, and keeps the screen awake. Remote controls work: ▲▼ change
  channel, ▶ skips, OK pauses or plays (or turns the TV on), 0-9 dial a code, Back clears digits then exits. The cursor
  hides itself until you move the mouse. TV browsers (Fire TV, Android/Google TV, Samsung, LG, Chromecast) start in TV mode
  automatically, and you can open `?tv=1` anywhere to start in it.
- **Party Quiz.** Press "Start a party quiz" in the 🎉 Party quiz box (or `Q`, or the button at the bottom of a phone remote). Guests scan the code, and each of the
  10 questions plays a mystery video from the current channel: name it, or guess its year. Everyone answers on their own phone,
  and faster right answers score more (1,000 down to 500 points). The TV shows the scores and crowns a winner. A phone that
  drops out and comes back keeps its score, and videos guests ordered wait until the quiz is over. The game lives in `party.js`.
- **Phone remote.** Press "Turn on phone remote" under Coming up (TV mode starts it automatically) and the
  TV shows a QR code and room code. Guests scan it, land on a simple remote page on their phone, search the menu and
  tap a video to add it. Their picks go behind your own orders and ahead of the phantom callers, are labelled with
  their name on the TV ("📱 Dana", "REQUESTED FROM DANA"), and are limited to 3 waiting per phone with a short pause
  between taps. It's peer-to-peer (WebRTC via PeerJS, vendored in `vendor/`), so there is no server to run; PeerJS's free
  public broker is only used to introduce the phone to the TV. Strict networks (some guest Wi-Fi) can block it.
- **Search** the menu by artist, song, genre or code, or switch to **Song** or **Artist** to match only titles or
  only artists (also on the phone remote). Accents and punctuation don't matter, so
  `sinead` finds Sinéad and `acdc` finds AC/DC. Press `/` to jump to the search box, `Enter` to
  order when there's exactly one match, `Esc` to clear.
- **Channel guide.** Pick a programming block (Totally 70s/80s/90s, Grunge & Alt Hour, 2000s
  Flashback, Country Roads, Throwback Mix — "Throwback Thursday" on Thursdays) and the phantom
  callers only request videos from that block, with a "NOW ENTERING" card and a tag in the corner
  of the screen. **Auto-Rotate** switches to the next block every 6 videos. Your own orders always
  play, whatever the block, and your choice is remembered between visits.
- **Program your own**: paste a YouTube link or ID and it gets a code in the 9900s
  (saved in your browser).
- Videos that can't be embedded are skipped automatically.

| Codes | Genre |
|-------|-------|
| 1000–1099 | Pop (98) |
| 1100–1199 | Rock (32) |
| 1200–1499 | 70s (174) |
| 1500–1799 | 80s (216) |
| 1800–1999 | 90s (136) |
| 2000–2199 | 90s Rock (141) |
| 2200–2399 | 2000s (98) |
| 2400–2499, 4000–4099 | Hip-Hop (108) |
| 2500–2599 | Latin (28) |
| 2600–2699 | Funk (10) |
| 2700–2799 | Indie (24) |
| 2800–2899 | Electronic (33) |
| 2900–2999 | Country (33) |
| 3000–3099 | Christmas (32) |
| 3100–3199 | New Year's (13, plus 7 borrowed from other genres) |
| 3200–3299 | Halloween (12, plus 2 borrowed) |
| 3300–3399 | Valentine's (9, plus 6 borrowed) |
| 3400–3499 | R&B (37) |
| 3500–3599 | K-Pop (17) |
| 3600–3699 | Weird & Wonderful (14) |
| 3700–3799 | Karaoke (66) |
| 9900–9999 | Your own |

Keys: `0`–`9` dial · `#` random code (within the current block) · `*`/`Esc` clear · `Space` pause · `S` skip · `/` search · `[` `]` channel · `P` power · `L` copy link · `F` facts · `G` guessing game · `Q` party quiz · `H` favorite · `T` TV mode.

## Running it

No build step and no API key needed. It's plain HTML/CSS/JS using the
[YouTube IFrame Player API](https://developers.google.com/youtube/iframe_api_reference).

```sh
python3 -m http.server 8000
# then open http://localhost:8000
```

Serve it over http(s) rather than opening `index.html` directly from disk, because YouTube
embeds can refuse to play on `file://` pages. It deploys as-is to any static host
(GitHub Pages, Netlify, Vercel, …).

## Adding songs to the menu

Edit `videos.js` and add an entry using the next unused code in the genre's block (the block ranges are listed at the top of the file):

```js
{ code: "1999", id: "dQw4w9WgXcQ", title: "Never Gonna Give You Up", artist: "Rick Astley", genre: "pop" },
```

To give a video its own trivia, add its code to `VIDEO_FACTS` in `facts.js` (or the artist's name to `ARTIST_FACTS`):

```js
"1999": ["One short, checked fact.", "Another one."],
```

Add the new code to its release year in `years.js` as well, so it plays on The Year Was… channel.
