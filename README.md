# Trackback Mini App

The Telegram Mini App behind @Track_backbot's **Open Trackback** button. Plain HTML, CSS and JavaScript, no build step.

- `index.html`: the page (Telegram's SDK, then `app.css` and `app.js`).
- `app.js`: the screens: Today, Coins, Alerts, Record, the coin page, search, groups, onboarding.
- `lib.js`: the logic without the page: formatting, price freshness, chart data, what each check established, list order, group loading. It's tested by `node --test tests/*.test.mjs` in the source archive.
- `mock.js` and `fixtures/`: **sample mode**, synthetic data only. Open `?fixture=busy` (or `stale`, `refresh-fails`, `empty`, `server-down`, `expired`) to try the app without Telegram. It never reaches the live server or live prices, and it's labelled "Sample data" on screen.
- `logo.jpg`: the Trackback logo.

Live data comes from the bot's app server (`?api=…`), which checks Telegram's signature on every request and shows each person only the groups they're in.
