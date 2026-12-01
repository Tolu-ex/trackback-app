# Trackback Mini App

The Telegram Mini App for [Trackback](https://t.me/Track_backbot): every coin your group scans, sorted by what Trackback sees in it, live alerts and how each call has done since, and Trackback's own track record.

It's a static page served by GitHub Pages. Its data comes from Trackback's own server, which answers only requests signed by Telegram for someone in the group. Prices of the coins on screen are refreshed from DexScreener in the phone itself. This repository holds no keys and no group data.

- `index.html`, `app.css`, `app.js`: the app, no build step.
- Opened outside Telegram it says so; it needs Telegram's sign-in to show anything.
