# Orbit Weather: the map

One forecast for where you are and the places you pin, to the township. Signs
in with the Orbit Pass (which keeps the pins); the kit draws the frame and
sends the notices. Live: https://orbit.jaypengx.com/weather/

## Rules

Jay's, dated (Taiwan day), newest wins; the family's are in Orbit-Core `docs/RULEBOOK.md`.

- 10-22 Graphs: rain bars by amount, the readout in the title line, no hint boxes, a graph never drags the sheet.
- 10-22 Typhoon day off: one number per county, the % the only indicator (no accuracy shown), the official word wins; hidden under 5%.
- 11-01 A day's sheet always has its graph: today's is the whole day, the hours gone by kept and faded, now marked (`sheetHours`, `past`).
- 11-03 Room to read: each part of 天氣 named in the kit's section head, 24 between parts, text at the family's sizes (a touch under Money's rows).
- 11-03 Nothing empty on a dry day: the rain track only when 30%+ comes within 24 hours, else one line saying when rain comes next (never past three days: `nextRain`); the sun's reading is the strongest UV still to come.
- 11-03 Weather draws its own flat pictures (`lib/icons.mjs`): no emoji, gradient, shadow or fixed colour in a drawing (tests check).
- 11-05 The temperature's pop fires only when it changes while that place is on screen, never on arriving.
- 11-06 搜尋地點 opens any township's whole 天氣 in a sheet, kept only on 加入 (one tap).
- 11-20 目前位置 or 我的行程 by where 我的行程 has you now (Jay: "not 1 km … whether it's in the same rain radar tile"): in that place's radar square (kit `radarSquare`, ~1.25 × 1.4 km; `offPlan`, `sameSquare`, also the line 我的行程 takes your own position by) Weather opens on 我的行程 and 目前位置 is no page; out of it, it opens on 目前位置. Picked again when the fix is in and after 5 minutes away, never after a place is chosen by hand; a notice's pin first; no position, 我的行程.
- 11-20 A place can be an exact spot (Jay chose: type an address or a landmark, no map): 搜尋地點 and 編輯地點 find them under the townships through the family's place search (Orbit-Core `/transit/search`, Google's within its free month). Only the radar's rain, the nearest station's now and the gauge are finer than a township; the hours and ten days are CWA's one point a township and Google's ~5 km grid. A township's own point is CWA's (`weather-towns.js`).
- 11-10 Rain coming is said so anyone gets it: how hard in words (毛毛雨 … 豪大雨, kit `rain-now.mjs`), never millimetres; when it starts and stops as clock times; what to do; how far it reaches (~1.5 km). Only rain the radar really sees, tracked as it moves, never CWA's hour-sum alone. The sky card, the hours, 降雨 and the notice say the same (`radarSay`, `radarHours`).
- 11-20 The rain notice reads at a glance (Jay: "too long and hard to read"): the title is the place (學校 快下雨了), the line under it only when it starts, how hard, when it stops and what to do (16:35 起小雨，約 17:00 停，記得帶傘); no minutes-from-now, no length, no radar line (the sky card keeps ~1.5 km).
- 11-10 問天氣 is code first: a question is read and answered by code from the forecast as one drawn row. No AI in it (12-29): a place the townships don't have is said not found.
- 11-24 Cut (with the thin cross-app features): a place following Class's timetable, 體育課's advice and 今天's lines. A place once 跟著課表 is the school on weekdays by its own hours (`cleanPin`).
- 12-14 我的行程's day is the whole day, as a place's (Jay: "don't limit 我的行程 to only now"): today's hours gone by each from where the plan had you, out of those places' kept hours (`routeForecast` `past`).
- 12-14 早晨天氣 is about 我的行程 (Jay: "that make more sense"): on a day that goes to more than one place, the notice is 「我的行程 今天天氣」 with the way (家 → 學校 → 家), the range where you'll be, the rain with where, and opens 我的行程; a day in one place keeps that place's brief (`pins.mjs` `dayStops`, Orbit-Core `weather.js` `routeBrief`).
- 12-20 The brief is two lines on a lock screen (Jay 12-14: "fit in well and is easy to read"; 12-20: four were cut off with "…", "keep temperature, rain probability"): the range and the chance of rain (降雨 40%) first, the sky or the way before them when it fits; then the one thing most worth doing (the umbrella, then a warning, then what to wear), a second beside it when it fits. Each line at most 18 Chinese characters, a smaller iPhone's width (Orbit-Core `weather.js` `NOTICE_LINE`, `NOTICE_LINES`).
- 12-14 The sky's word on top is the forecast's, never the radar's (Jay: the radar "is not as accurate, don't let it dominate"); the radar speaks in its own card, asked again on each look (below).
- 12-28 The sheets in the family's rich look (Jay: "outdated and ugly UI" of the day's sheet's four solid slabs, 12-17's): a day's sheet opens on one hero in that day's sky's colour (`cards.mjs heroRead`: the high with the low quieter beside it, the sky, 體感, three figures on it; an hour under a finger reads in the same places), then its graphs on one card, each named with its colour tile. No faded area under a graph's line; the high's and low's words never cross the line at now; a day's rain is drawn from 30% or 0.5 mm, else its most in words. The sky's moving layer stays on the sky (Jay: "I used to love that animation").
- 12-31 Weather is built from the family's pieces (Jay: "the ugliest in all apps and the UI doesn't even align with the regular orbit apps"; it replaces 12-17's title, 12-18's solid advice, 12-22's coloured place cards and 12-23's washed cards). One hero in the sky's colour, everything else plain cards: colour only on an icon's tile, a level's dot (UV, air), and temperature itself (a day's range, the line under 每小時, one scale: `graph.mjs tempColor`). 每小時 marks now by its word in the accent and a dot on that line, never a solid block (Jay the same day: "This part is ugly"). Nothing said twice: the place is the hero's first line (天氣 has no page title; the name opens 地點), the day's 最高, 最低, 體感 and 降雨 its one line of facts, its stops only on 我的行程. The order is the hours, the ten days as rows (a phone shows five, then 再看 5 天; 我的行程 says the day's places under its name), the advice as rows (`adviceRow`), the readings two to a line on one card (體感 only to fill a line). An order kept from before that equals the old first one counts as not chosen (`pins.mjs` `LAYOUT_V`).
- 12-28 我的行程's day graph is one unbroken line (and 體感's) through the whole day, across each move too, the place's name on a block under its hours (`staysOf`) saying where each part comes from (Jay: "Fix this" on a line a stay, which broke the day into three pieces with a gap and a cliff at each move). The high and low are the day's own, wherever they fall; the finger reads every hour.
- 12-28 A day's sheet's moving layer follows the hour under a finger (Jay: "Don't play the raining animation when I am hovering on a not raining time"): rain only behind an hour that reads rain, that hour's cloud, sun or stars otherwise, faded across (still with reduced motion), the day's again on release; the layer names its own sky (`cards.mjs hourSky`, `fxTo`).
- 12-19 A day's graph lets go: the big card opens the whole day (never pinned at the hour rain is due), an hour tapped on 每小時 opens on that hour, and lifting a finger after scrubbing goes back to the whole day (Jay: "why I am stuck hovering at this specific point of time").
- 12-22, 12-31 Rich hero + glow (the family's RULEBOOK §3): 天氣's sky card is the kit's hero in the sky's colour (`cards.mjs skyColor`: sun, part cloud, cloud, rain, storm, night). 地點: the place on 天氣 as that same card, the others one list (their colour's tile, the sky and when rain comes, now over the range; 我的行程 where it has you), 加入地點 its last row; 早晨天氣 and 版面 a short list at the end; the title's 編輯 turns the places into rows, a pin opening its editor.
- One number means one thing everywhere: the line, the graph and the 10 days read the same hours; today's rain chance and advice count only the hours ahead (`dayPop`).
- No source named on screen (a test checks); no sentence over the hours (a test checks); no warning banner. An old forecast is never read as now: faded, 更新中, hidden past 6 hours.
- Light and dark from the kit's tokens; the sky stays in its card at the top in both. English through `W(zh, en)`; place names in English by the kit's `place()` (RULEBOOK 10-27), a pin's own name as typed. Abroad (11-06): Google alone in the place's time zone, OpenStreetMap's name; metric only.

## How it works

- **One answer.** The proxy (Orbit-Core `weather.js`, `/weather?lat=&lon=`) blends Google Weather, CWA, MOENV and real stations for a ~1 km cell, learning whom to trust (`weather-skill.js`); the app gets one value per thing. `/weather/where` names the township, `/weather/places` lists them all; an address or landmark is the family's `/transit/search` (`searchSpots`, `spotAt`).
- **Opens at once** on the last forecast kept and refreshes behind it, asked again once 15 minutes old, 5 with the radar's rain (opening, coming back, a change of place or tab, each minute on screen); a newer radar is drawn even on the same forecast (Jay 12-14: the radar is right, it just wasn't asked again on coming back). A stalled request is dropped and asked again; the forecast is drawn before the place's name. Location: a quick fix first, GPS after; asked again only if GPS lands in another cell.
- **Rain soon:** the radar first (the proxy's `radar`, Orbit-Core `weather-radar.js`, read by the kit's `rain-now.mjs`) as a panel on the sky card (`cards.mjs radarPanel`); without it, `lib/soon.mjs` (a wet hour within 2 hours of a dry one). The notice is Orbit-Core `weather.js radarNotice`.
- **颱風:** only while CWA has a warning out: the county's 停班停課 once listed, else a fitted chance (the proxy's `dayOff`, Orbit-Core `typhoon.js`).
- **Two tabs:** 天氣 (the sky card, every hour of the next day, the owner's cards in 版面's order; a swipe goes to the next place, `daySwipe`) and 地點 (search, the place in view as the hero, the others as a list, 早晨天氣, 版面 put in order with the kit's `reorder`). `#tab=places`, `#pin=<id>`.
- **Pins** (`lib/pins.mjs`, payload `w1:`, one home pin) are saved on the Pass through the kit's `pass-sync.mjs`. **我的行程** (`lib/plan.mjs`): each hour is the forecast of where you'll be (pins; the phone's real position wins).
- **Every screen:** wide, 天氣 is the kit's board (`pages.mjs nowBoard`, 12-29): now and the ten days (rows, low to high on one scale) on the left, the hours across the rest, the readings and the advice under them (as many rows as the columns hold); on a tablet upright now and the hours run across. 地點: the search, the hero and the settings in one column, the list in the other.
- **Notices** (the kit's): the morning brief at the set time (about the day's 我的行程 when it goes to more than one place, else that place's) and the rain watch 07:00–21:00. **Offline:** the last forecast with the kit's capsule.

## Files

| File | What |
| --- | --- |
| `public/app.mjs`, `index.html`, `weather.css` | The page and its flow: session, location, pages, pins, sheets |
| `public/lib/api.mjs` | The proxy, the device's position, this device's copies |
| `public/lib/pages.mjs` | 天氣 (the sky card, the hours, the ten days, the advice, the readings) and 地點 (the place in view as the hero, the others as a list, the settings) |
| `public/lib/cards.mjs` | The sheets 天氣 opens (a day, a metric, the advice, 更多資訊), the day off, and the rules the pages share (the sky and its colour, a place's name, a day's rain chance, the advice in order) |
| `public/lib/graph.mjs` | Every graph (one frame: `chart`) |
| `public/lib/pins.mjs`, `plan.mjs`, `soon.mjs` | Pins; 我的行程; the rain-soon heads-up |
| `ask.mjs` | What an AI app is told (the door's `mcp/weather.js` asks it by name): the screens' own forecast, 我的行程 and day off, said in words; deployed as `orbit-ask-weather` (Core's `deploy/ask-worker.mjs`), keeps nothing asked. A new feature gets its answer there too |
| `public/lib/ask.mjs` | 問天氣: a question read into a day, a place and what's asked, answered from the forecast |
| `public/lib/format.mjs`, `sun.mjs`, `icons.mjs` | Labels and colours (rain levels, what to wear, AQI names, stale text: one rule each); sunrise/sunset; the app's own pictures |
| `public/lib/advice-en.mjs` | English (words from the kit's `lang.mjs`); the proxy's advice turned over |
| `public/lib/testing.mjs` | The 測試工具's Weather switches (kit `testtools.mjs`, unlocked on the Pass): `typhoon` (official/chance), `radar` (soon/now), `airBad`, `extreme` (heat/cold), `forecastFail`; applied in `forecastOf`/`loadPage` to what's drawn only |
| `public/sw.js` | Offline and notices |

The proxy's reads: `GET /weather?lat=&lon=` (the blend for a ~1 km cell,
kept 15 minutes in KV), `/weather/where` (the township), `/weather/places`
(every township, for the pin picker).

## Run and test

```bash
npm test
```

```bash
node ../Orbit-Core/tools/preview.mjs weather --live --width 375
```

Without `--live`, the preview uses saved fixtures (Taipei 101; `--no-geo`
refuses the position). A push to `main` tests, stamps versions and deploys to Cloudflare.

## If you change…

| This | Also check |
| --- | --- |
| A field the page reads | `Orbit-Core/weather.js` and its fixtures |
| What a graph or row shows | Every place reading the same hours |
| A notice | The kit's `weather:*` kinds and `push.js` `weatherCheck` |
| The pins' shape (`w1:`) | Older copies, `plan.mjs`, each notice's place |
