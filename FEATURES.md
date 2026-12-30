# Features kept

Every feature a person uses in this app, with the code that makes it.
`tests/features.test.mjs` fails if any mark below disappears, so a refactor cannot
drop a feature silently (2026-11-03, after the lost-features audit).
To remove a feature on purpose, delete its line here in the same commit and say why.
- Graphs: rain bars by amount, UV, air, the day's temperature — `public/lib/graph.mjs`: `rainGraph`, `uvGraph`, `airGraph`, `dayCharts`
- Graphs drawn for a wide sheet's width — `public/app.mjs`, `public/lib/graph.mjs`: `chartWidth`, `fitCharts`
- A finger on a graph reads it out — `public/app.mjs`: `armScrub`
- A day's sheet with the family's day strip — `public/app.mjs`: `openDay`, `dayBar`
- A measure's own sheet — `public/app.mjs`: `openMetric`
- Typhoon 停班停課 per county — `public/lib/cards.mjs`: `停班停課`
- Places and 行程: 地點, the place on 天氣 as the hero in its sky's colour, the others as small cards in theirs (now, the sky, the range; 我的行程 where it has you), the next hours of rain where rain comes; 編輯 turns them into rows, a pin opening its editor (Jay 2026-12-22) — `public/lib/pages.mjs`, `public/lib/cards.mjs`: `placesHtml`, `placeHero`, `placeCard`, `wx-place-row`, `ot-pr`, `我的行程`
- 加入地點 the last tile of 地點's cards (with none yet, what a place is for), and 設定時間 offered once a place is added — `public/lib/pages.mjs`, `public/app.mjs`: `wx-add`, `設定時間`
- 搜尋地點: a place's whole 天氣 once in a sheet, nothing kept unless 加入 (one tap, named after its town); its name, home and hours are 編輯's, the hours only if wanted (Jay 2026-11-06) — `public/app.mjs`, `public/lib/pages.mjs`: `findSheet`, `lookAt`, `addLook`, `data-act="find"`, `固定時間在這裡`, `bare`
- 目前位置 only when you aren't where 我的行程 has you (the same radar square), and the app opens on it then, else on 我的行程 (Jay 2026-11-20) — `public/app.mjs`, `public/lib/pins.mjs`: `shownPages`, `hereAtPlace`, `offPlan`, `sameSquare`, `openKey`
- An exact spot: 搜尋地點 and 編輯地點 › 換地點 (a sheet of its own) find addresses and landmarks (竹北高中) under the townships, kept at their exact position, named after the spot (Jay 2026-11-20) — `public/app.mjs`, `public/lib/api.mjs`: `searchSpots`, `spotAt`, `data-find-spot`, `placePicker`, `pinnedNear`
- 問天氣: a question in 搜尋地點 (明天竹北會下雨嗎) answered in one row from Orbit's forecast by code; a place not among the townships said not found (Jay 2026-11-10; no AI since 12-29) — `public/lib/ask.mjs`: `readAsk`, `answerOf`; `public/app.mjs`: `answerAsk`, `askAi`, `data-ask-ai`; Orbit-Core `weather-ask`
- 天氣 on a wide screen: now, the ten days as rows, the hours across, the readings and more of the advice in columns that end together — `public/lib/pages.mjs`: `nowBoard`, `ot-drs`
- A phone on its side: 天氣 and 地點 in two set columns, the title, search and 編輯 in one row — `public/weather.css`: `q-side`
- 版面 (what shows, in its order on 天氣) — `public/app.mjs`, `public/lib/pages.mjs`: `版面`, `shownCards`
- 天氣: today and the days ahead on one page (the hours, the readings, the advice, the ten days) — `public/lib/pages.mjs`: `nowHtml`, `readings`, `advice`, `days`
- The advice as solid tiles in their kind's colour, 留意 on the pressing ones, on the page (four, the rest behind 全部), in its sheet and a day's sheet — `public/lib/cards.mjs`: `tipTile`, `adviceTiles`, `wx-tip`
- The sky in its card at the top, in the sky's colour (Jay 2026-12-22): now, the high and low, the day's stops or turns — `public/lib/pages.mjs`, `public/lib/cards.mjs`, `public/app.mjs`, `public/weather.css`: `ot-hero`, `skyClass`, `skyColor`, `ot-day`
- 天氣's title line: today and today's chance of rain still to come (週二 12/22 · 降雨 10%) — `public/lib/pages.mjs`: `headLine`, `q-page-line`
- A swipe goes to the place beside, the title says which and opens 地點 — `public/app.mjs`, `public/lib/pages.mjs`: `daySwipe`, `data-act="places"`
- 我的行程's ten days say every place you'll be each day (a school day 學校·家, never 學校 alone: its numbers are both places'), a stretch of days a place (the hours' rail) — `public/lib/pages.mjs`: `ot-where is-days`
- 我的行程's radar shower: each 5 minutes from the radar of where you'll be then, as on a city's page (Jay 2026-11-14) — `public/lib/plan.mjs`: `routeRadar`
- 我的行程's radar, both places in one card: the axis marks when the bars go on to the next place, and rain at the route's other places is a line of its own, said while it's dry where you are (Jay 2026-11-24) — `public/lib/plan.mjs`, `public/lib/cards.mjs`: `moves`, `also`, `alsoSay`, `wx-radar-move`
- A dry day's rain is one line saying when rain comes next (never an empty track); the sun's row is the day's peak still to come, after dark tomorrow's; a reading in words (06:50 起小雨, 正在下小雨, 三天內不太會下雨) is one phrase at one size across its tile — `public/lib/pages.mjs`: `nextRain`, `is-words`, `uvDay`
- 早晨天氣 time and 版面 in 地點 — `public/lib/pages.mjs`: `brief-time`, `data-act="layout"`
- 早晨天氣 about 我的行程 (家 → 學校 → 家, opens 我的行程) — `public/lib/pins.mjs`: `dayStops`, `pin=plan`
- 定位 asks where the phone is; an old copy says so — `public/lib/pages.mjs`: `data-locate`, `wx-stale`
- Coming back asks the radar again once it's 5 minutes old and draws it, the same forecast or not — `public/lib/api.mjs`: `RADAR_MS`, `forecastSig`; `public/app.mjs`: `pageshow`
