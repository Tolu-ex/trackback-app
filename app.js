// Trackback Mini App. Live data from the bot's own app server (?api=…, behind Telegram's sign-in); prices of what's on
// screen refreshed from DexScreener in the phone itself, so opening the app never adds work for the bot.
const tg = window.Telegram?.WebApp ?? null;
const qs = new URLSearchParams(location.search);
const API = (qs.get("api") || "").replace(/\/+$/, "");
const FIXTURE = qs.get("fixture");
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const H = 3_600_000;

// ── Small things ──────────────────────────────────────────────────────────
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
function money(n) {
  if (!(n > 0)) return "—";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e5) return `$${Math.round(n / 1e3)}K`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n)}`;
}
function priceText(p) {
  if (!(p > 0)) return "—";
  if (p >= 1) return `$${p.toFixed(p >= 100 ? 2 : 4)}`;
  const zeros = Math.floor(-Math.log10(p));
  return `$${p.toFixed(Math.min(12, zeros + 4))}`;
}
const toMs = (t) => (t && t < 1e12 ? t * 1000 : t);
function ago(t, now = Date.now()) {
  const s = Math.max(0, Math.round((now - toMs(t)) / 1000));
  if (s < 60) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)} days ago`;
}
const ageShort = (t, now = Date.now()) => { const h = (now - toMs(t)) / H; return h < 1 ? `${Math.max(1, Math.round(h * 60))}m` : h < 48 ? `${Math.round(h)}h` : `${Math.round(h / 24)}d`; };
const cap1 = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
/** A group's name as people say it: "Degens server (business arc)" is "Degens server". */
const groupName = (t) => String(t ?? "").replace(/\s*\([^)]*\)\s*$/, "").trim() || "your group";
const CHAIN = { solana: "Solana", bsc: "BNB Chain", base: "Base", ethereum: "Ethereum", robinhood: "Robinhood", hyperevm: "HyperEVM", arbitrum: "Arbitrum", arc: "Arc", elysium: "Elysium" };
const CHAIN_SHORT = { solana: "SOL", bsc: "BSC", base: "BASE", ethereum: "ETH", robinhood: "RH", hyperevm: "HYPE", arbitrum: "ARB", arc: "ARC", elysium: "ELY" };
const chainName = (c) => CHAIN[c] ?? cap1(c ?? "");
const chainShort = (c) => CHAIN_SHORT[c] ?? String(c ?? "").slice(0, 4).toUpperCase();
const haptic = {
  tap: () => tg?.HapticFeedback?.impactOccurred?.("light"),
  pick: () => tg?.HapticFeedback?.selectionChanged?.(),
  ok: () => tg?.HapticFeedback?.notificationOccurred?.("success"),
};
const store = {
  get(k, d) { try { const v = localStorage.getItem(`tb:${k}`); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(`tb:${k}`, JSON.stringify(v)); } catch {} },
};
const ICON = {
  chevronDown: '<svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  search: '<svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>',
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8.5 2.5v4M15.5 2.5v4"/></svg>',
  alerts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9"/><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0"/></svg>',
  record: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20V11M12 20V5M19 20v-6"/></svg>',
  clock: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  clear: '<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="m15 9-6 6M9 9l6 6" stroke="var(--bg)" stroke-width="2.2" stroke-linecap="round"/></svg>',
  check: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
};

// ── State ─────────────────────────────────────────────────────────────────
const state = {
  groups: [], groupId: null, data: null, byId: new Map(), loadedAt: 0,
  view: "today", from: "today", coinId: null, tf: "1h", kind: "all", open: {},
  live: {}, logos: store.get("logos", {}), q: "", recent: store.get("recent", []),
  firstPaint: true, ct: store.get("chart", "line"),
};
const live = (c) => state.live[c.id];
const priceOf = (c) => live(c)?.price ?? c.price;
const mcapOf = (c) => (c.supply ? priceOf(c) * c.supply : c.mcap && c.price ? (c.mcap * priceOf(c)) / c.price : c.mcap);
const sinceOf = (c) => (c.scanPrice > 0 ? priceOf(c) / c.scanPrice : null);

// ── Telegram ──────────────────────────────────────────────────────────────
function applyScheme() {
  // Telegram's own theme inside Telegram; the device's setting anywhere else.
  const scheme = tg?.initData ? (tg.colorScheme === "light" ? "light" : "dark") : matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark";
  document.documentElement.dataset.scheme = scheme;
  const bg = scheme === "light" ? "#f4f4f6" : "#000000"; // the page's own ground, so Telegram's bars run into it seamlessly
  $('meta[name="theme-color"]')?.setAttribute("content", bg);
  try { tg?.setHeaderColor?.(bg); tg?.setBackgroundColor?.(bg); tg?.setBottomBarColor?.(bg); } catch {}
}
if (tg) {
  tg.ready();
  tg.expand?.();
  try { tg.disableVerticalSwipes?.(); } catch {}
  applyScheme();
  tg.onEvent?.("themeChanged", () => { applyScheme(); render(); });
  tg.BackButton?.onClick?.(() => goBack());
} else applyScheme();

async function api(path) {
  const r = await fetch(`${API}${path}`, { headers: { "x-telegram-init-data": tg?.initData ?? "" }, cache: "no-store" });
  if (!r.ok) { const e = new Error(`api ${r.status}`); e.status = r.status; throw e; }
  return r.json();
}

// ── Loading ───────────────────────────────────────────────────────────────
function setData(data) {
  state.data = data;
  state.byId = new Map((data.coins ?? []).map((c) => [c.id, c]));
  state.loadedAt = Date.now();
}
async function loadGroup(id) {
  if (FIXTURE) return;
  setData(await api(`/api/group?id=${encodeURIComponent(id)}`));
  state.groupId = id;
  store.set("group", id);
}
async function boot() {
  shell();
  const splash = showSplash();
  const started = Date.now();
  try {
    if (FIXTURE) {
      const r = await fetch(FIXTURE, { cache: "no-store" });
      const data = await r.json();
      setData(data);
      state.groups = [{ id: data.group.id, title: data.group.title }];
      state.groupId = data.group.id;
    } else {
      if (!tg?.initData) throw Object.assign(new Error("outside telegram"), { status: "tg" });
      if (!API) throw Object.assign(new Error("no api"), { status: "api" });
      const me = await api("/api/me");
      state.groups = me.groups ?? [];
      if (!state.groups.length) throw Object.assign(new Error("no groups"), { status: "none" });
      const saved = store.get("group", null);
      if (state.groups.some((g) => g.id === saved)) await loadGroup(saved);
      else {
        // First open: the group with the most coins scanned today, not just the first one listed.
        const all = await Promise.all(state.groups.map((g) => api(`/api/group?id=${encodeURIComponent(g.id)}`).then((d) => ({ g, d }), () => null)));
        const best = all.filter(Boolean).sort((a, b) => b.d.today.length - a.d.today.length || b.d.coins.length - a.d.coins.length)[0];
        if (!best) throw Object.assign(new Error("no data"), { status: 503 });
        setData(best.d); state.groupId = best.g.id; store.set("group", best.g.id);
      }
    }
    await new Promise((r) => setTimeout(r, Math.max(0, 650 - (Date.now() - started))));
    render();
    hideSplash(splash);
    if (!(await onboarded())) showOnboarding();
    refreshLive();
    checkPaid();
    setInterval(refreshGroup, 60_000);
    setInterval(refreshLive, 20_000);
    setInterval(tickLabels, 5_000);
  } catch (err) {
    hideSplash(splash);
    showProblem(err.status);
  }
}
async function refreshGroup() {
  if (FIXTURE || !state.groupId || document.hidden) return;
  try { setData(await api(`/api/group?id=${encodeURIComponent(state.groupId)}`)); render({ quiet: true }); checkPaid(); } catch {}
}

// ── Live prices from DexScreener, for what's on screen ────────────────────
async function refreshLive(only = null) {
  if (document.hidden || !state.data) return;
  const ids = only ?? [...new Set($$("[data-id]").map((el) => el.dataset.id))];
  const coins = ids.map((id) => state.byId.get(id)).filter(Boolean);
  const byChain = new Map();
  for (const c of coins) { if (!byChain.has(c.chain)) byChain.set(c.chain, []); byChain.get(c.chain).push(c); }
  const jobs = [];
  for (const [chain, list] of byChain) {
    for (let i = 0; i < list.length; i += 30) {
      const batch = list.slice(i, i + 30);
      jobs.push(fetch(`https://api.dexscreener.com/tokens/v1/${encodeURIComponent(chain)}/${batch.map((c) => encodeURIComponent(c.id)).join(",")}`, { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : []))
        .then((pairs) => {
          for (const c of batch) {
            const mine = (Array.isArray(pairs) ? pairs : []).filter((p) => String(p.baseToken?.address ?? "").toLowerCase() === c.id.toLowerCase() && Number(p.priceUsd) > 0);
            const pair = mine.find((p) => c.pair && String(p.pairAddress).toLowerCase() === String(c.pair).toLowerCase()) ?? mine.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
            if (!pair) continue;
            const before = live(c)?.price ?? c.price;
            state.live[c.id] = { price: Number(pair.priceUsd), change24: Number(pair.priceChange?.h24), at: Date.now(), prev: before };
            const img = pair.info?.imageUrl;
            if (typeof img === "string" && /^https:\/\//.test(img) && state.logos[c.id] !== img) { state.logos[c.id] = img; paintLogo(c.id); }
          }
        })
        .catch(() => {}));
    }
  }
  await Promise.all(jobs);
  const keys = Object.keys(state.logos);
  if (keys.length > 600) for (const k of keys.slice(0, keys.length - 600)) delete state.logos[k];
  store.set("logos", state.logos);
  patchLive();
}
/** Live numbers into what's already drawn, each flashing its direction once. */
function patchLive() {
  // The first live price only replaces the bot's reading, quietly; a flash marks a change after that.
  for (const el of $$("[data-mc]")) {
    const c = state.byId.get(el.dataset.mc); if (!c) continue;
    const text = moneyShort(mcapOf(c));
    if (el.textContent !== text) { if (el.dataset.ticked && live(c)?.prev != null) flash(el, priceOf(c) >= live(c).prev); el.textContent = text; }
    if (live(c)) el.dataset.ticked = "1";
  }
  const mark = (el, x) => { el.textContent = moveText(x); el.classList.toggle("up", x >= 1); el.classList.toggle("down", x < 1); };
  for (const el of $$("[data-since]")) { const c = state.byId.get(el.dataset.since); if (c) mark(el, sinceOf(c)); }
  for (const el of $$("[data-after]")) { const c = state.byId.get(el.dataset.after), from = Number(el.dataset.from); if (c && from > 0) mark(el, priceOf(c) / from); }
  // Each scan line ends at the live price, so it is drawn again when that moves.
  for (const el of $$("[data-spark]")) {
    const c = state.byId.get(el.dataset.spark), l = c && live(c);
    if (l && el.dataset.drawn !== String(l.at)) { el.innerHTML = sparkSvg(c, Number(el.dataset.at), Number(el.dataset.base)); el.dataset.drawn = String(l.at); }
  }
  const q = $("[data-quote]");
  if (q && !state.scrubbing) {
    const c = state.byId.get(q.dataset.quote);
    setQuote(c, null);
    const chart = $("[data-chart]");
    if (chart && live(c) && chart.dataset.drawn !== String(live(c).at)) drawChart();
  }
}
function flash(el, up) {
  el.classList.remove("flash-up", "flash-down");
  void el.offsetWidth;
  el.classList.add(up ? "flash-up" : "flash-down");
  setTimeout(() => el.classList.remove("flash-up", "flash-down"), 650);
}
/** Times that say "ago" stay true while the app sits open. */
function tickLabels() {
  if (state.view === "coin" && !state.scrubbing) { const c = state.byId.get(state.coinId); if (c) setQuote(c, null); }
}

// ── Pieces ────────────────────────────────────────────────────────────────
// The idea the whole app hangs on: every coin is measured from the moment the group found it. One mark carries it,
// the scan line: grey before the scan, then green while the coin is above its scan price and red while it's below.
ICON.copy = '<svg class="i-a" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/></svg>';
ICON.done = '<svg class="i-b" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
ICON.line = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l5-6 4 3.5 5-7 4 4"/></svg>';
ICON.candles = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3v4M8 17v4M16 5v5M16 18v2"/><rect x="5.5" y="7" width="5" height="10" rx="1.2"/><rect x="13.5" y="10" width="5" height="8" rx="1.2"/></svg>';
ICON.ok = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>';
ICON.none = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" aria-hidden="true"><path d="M6 12h12"/></svg>';
ICON.warn = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" aria-hidden="true"><path d="M12 6v8M12 18.5v.01"/></svg>';

function logoHtml(c, cls = "logo") {
  const url = state.logos[c.id];
  return `<span class="${cls}" data-logo="${esc(c.id)}" aria-hidden="true">${esc(String(c.symbol ?? "?").slice(0, 2))}${url ? `<img alt="" src="${esc(url)}" onload="this.classList.add('on')" onerror="this.remove()">` : ""}</span>`;
}
function paintLogo(id) {
  for (const el of $$(`[data-logo="${CSS.escape(id)}"]`)) {
    if (el.querySelector("img")) continue;
    const img = new Image();
    img.alt = ""; img.onload = () => img.classList.add("on"); img.onerror = () => img.remove();
    img.src = state.logos[id];
    el.append(img);
  }
}
/** A move against a reference price: +1.4%, −87%; from ×2 up, the multiple the group talks in. */
const pct = (r) => (!Number.isFinite(r) ? "—" : `${r >= 0 ? "+" : "−"}${Math.abs(r) < 0.1 ? Math.abs(r * 100).toFixed(1) : Math.round(Math.abs(r * 100))}%`);
const moveText = (x) => (!(x > 0) ? "—" : x >= 2 ? `×${x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1) : x.toFixed(2)}` : pct(x - 1));
/** A call's name for a one-line row: "at a sharp zigzag floor, hourly chart" is "sharp zigzag (1h)". */
const shortLabel = (l) => String(l).replace(/^(at (its|a) |back at its )/, "").replace(/zigzag floor/, "zigzag").replace(", hourly chart", " (1h)").replace(", 4-hour chart", " (4h)").replace(", daily chart", " (1d)");
/** Two figures, for a crowded line: $1.6M, $331K. */
const moneyShort = (n) => (!(n > 0) ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e8 ? `$${Math.round(n / 1e6)}M` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);
const callsOf = (id) => (state.data?.calls ?? []).filter((k) => k.id === id);
function latestCall(id, section) {
  const now = state.data?.asOf ?? Date.now();
  return (state.data?.calls ?? []).find((k) => k.id === id && k.section === section && now - k.t <= 24 * H) ?? null;
}
/** A moment, the way people say it: "now", "Today 14:05", "Yesterday 09:10", "Mon 22:40". */
function clock(t) {
  if (Date.now() - t < 5 * 60_000) return "now";
  const d = new Date(t), hm = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  const day = d.toDateString() === new Date().toDateString() ? "Today" : d.toDateString() === new Date(Date.now() - 24 * H).toDateString() ? "Yesterday" : d.toLocaleDateString([], { weekday: "short" });
  return `${day} ${hm}`;
}

// ── The scan line ─────────────────────────────────────────────────────────
/** What turns a price into a market cap: the supply, or what the bot's own reading implies. */
const scaleOf = (c) => c.supply ?? (c.mcap && c.price ? c.mcap / c.price : 1);
/** The coin's market cap through time: the bot's hourly closes, the moment `anchor` [t, price] exactly as it was (so the
 *  line passes through the scan, or the call), and the live price now. */
function seriesOf(c, anchor) {
  const s = scaleOf(c), now = Date.now();
  const pts = (state.data.candles?.[c.id] ?? []).filter((r) => r[4] > 0).map((r) => [Math.min(r[0] * 1000 + H, now - 1), r[4] * s]);
  // The moment goes in only when the candles reach back to it; a line across days with no prices would be made up.
  if (anchor?.[1] > 0 && (!pts.length || anchor[0] >= pts[0][0] - 2 * H)) pts.push([anchor[0], anchor[1] * s]);
  const m = mcapOf(c);
  if (m > 0) pts.push([now, m]);
  return pts.sort((a, b) => a[0] - b[0]);
}
const lerp = (a, b, t) => a[1] + ((b[1] - a[1]) * (t - a[0])) / (b[0] - a[0] || 1);
function valueAt(pts, t) {
  if (!pts.length) return NaN;
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (pts[i][0] >= t) return lerp(pts[i - 1], pts[i], t);
  return pts.at(-1)[1];
}
let uid = 0;
/** The scan line's geometry and drawing. `from`: the window's start; `at`: the anchor moment; `base`: its market cap. */
function scanLine(pts, { from, at, base, w, h, padX = 2, padY = 3, stroke = 1.5, wash = 0.16 }) {
  let vis = pts.filter((p) => p[0] >= from);
  const before = pts.filter((p) => p[0] < from).at(-1);
  if (before && vis.length) vis = [[from, lerp(before, vis[0], from)], ...vis];
  if (vis.length < 2 || !(base > 0)) return null;
  const t0 = vis[0][0], t1 = vis.at(-1)[0];
  let lo = Math.min(base, ...vis.map((p) => p[1])), hi = Math.max(base, ...vis.map((p) => p[1]));
  if (hi - lo < hi * 0.004) { hi *= 1.01; lo *= 0.99; }
  const x = (t) => padX + ((t - t0) / (t1 - t0 || 1)) * (w - 2 * padX);
  const y = (v) => padY + ((hi - v) / (hi - lo)) * (h - 2 * padY);
  const line = (list) => list.map((p, i) => `${i ? "L" : "M"}${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join("");
  // Solid where there are prices; dotted across a stretch of more than 3 hours without any.
  const at2 = (p) => `${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`;
  const split = (list) => {
    let solid = "", gap = "";
    list.forEach((p, i) => {
      if (!i) { solid += `M${at2(p)}`; return; }
      if (p[0] - list[i - 1][0] > 3 * H) { gap += `M${at2(list[i - 1])}L${at2(p)}`; solid += `M${at2(p)}`; } else solid += `L${at2(p)}`;
    });
    return { solid, gap };
  };
  const pre = vis.filter((p) => p[0] <= at), post = vis.filter((p) => p[0] >= at);
  const yb = y(base), n = ++uid;
  let svg = `<path d="M${padX} ${yb.toFixed(1)}H${w - padX}" class="sl-base"/>`;
  if (pre.length >= 2) { const sp = split(pre); svg += `<path d="${sp.solid}" class="sl-pre" stroke-width="${stroke}"/>${sp.gap ? `<path d="${sp.gap}" class="sl-pre sl-gap" stroke-width="${stroke}"/>` : ""}`; }
  if (post.length >= 2) {
    const p = line(post), sp = split(post), area = `${p}L${x(post.at(-1)[0]).toFixed(1)} ${yb.toFixed(1)}L${x(post[0][0]).toFixed(1)} ${yb.toFixed(1)}Z`;
    svg += `<defs><clipPath id="ab${n}"><rect x="0" y="-20" width="${w}" height="${(yb + 20).toFixed(1)}"/></clipPath><clipPath id="be${n}"><rect x="0" y="${yb.toFixed(1)}" width="${w}" height="${(h - yb + 20).toFixed(1)}"/></clipPath>`
      + `<linearGradient id="ga${n}" gradientUnits="userSpaceOnUse" x1="0" y1="${padY}" x2="0" y2="${yb.toFixed(1)}"><stop offset="0" stop-color="var(--line-up)" stop-opacity="${wash}"/><stop offset="1" stop-color="var(--line-up)" stop-opacity="0"/></linearGradient>`
      + `<linearGradient id="gb${n}" gradientUnits="userSpaceOnUse" x1="0" y1="${yb.toFixed(1)}" x2="0" y2="${h - padY}"><stop offset="0" stop-color="var(--line-down)" stop-opacity="0"/><stop offset="1" stop-color="var(--line-down)" stop-opacity="${wash}"/></linearGradient></defs>`
      + `<path d="${area}" fill="url(#ga${n})" clip-path="url(#ab${n})"/><path d="${area}" fill="url(#gb${n})" clip-path="url(#be${n})"/>`
      + [[sp.solid, ""], [sp.gap, " sl-gap"]].filter(([dd]) => dd).map(([dd, k]) => `<path d="${dd}" class="sl-up${k}" stroke-width="${stroke}" clip-path="url(#ab${n})"/><path d="${dd}" class="sl-dn${k}" stroke-width="${stroke}" clip-path="url(#be${n})"/>`).join("");
  }
  const end = vis.at(-1);
  return { svg, x, y, yb, vis, t0, t1, end, up: end[1] >= base };
}
/** A row's scan line, 56 by 26: a short run-up, the moment, and everything since. */
function sparkSvg(c, at, price) {
  const pts = seriesOf(c, [at, price]);
  const lead = Math.max(3 * H, 0.3 * (Date.now() - at));
  const g = scanLine(pts, { from: at - lead, at, base: price * scaleOf(c), w: 56, h: 26, padX: 2.5, padY: 3 });
  if (!g) return "";
  return `<svg class="spark" viewBox="0 0 56 26" width="56" height="26" aria-hidden="true">${g.svg}<circle cx="${g.x(g.end[0]).toFixed(1)}" cy="${g.y(g.end[1]).toFixed(1)}" r="2" class="${g.up ? "fill-up" : "fill-dn"}"/></svg>`;
}

// ── Rows ──────────────────────────────────────────────────────────────────
/** One coin: logo; ticker over one fact; its scan line; its move since the scan. */
function coinRow(c, metaHtml, attrs = null) {
  const x = sinceOf(c);
  return `<button class="row" ${attrs ?? `data-open="${esc(c.id)}"`} data-id="${esc(c.id)}">${logoHtml(c)}<span class="row-main"><span class="sym">$${esc(c.symbol)}</span><span class="meta">${metaHtml}</span></span><span class="spark-slot" data-spark="${esc(c.id)}" data-at="${c.scannedAt}" data-base="${c.scanPrice}">${sparkSvg(c, c.scannedAt, c.scanPrice)}</span><span class="end"><span class="move ${x >= 1 ? "up" : "down"}" data-since="${esc(c.id)}">${moveText(x)}</span><span class="when">${esc(ageShort(c.scannedAt))} ago</span></span></button>`;
}
// Worked out here, live, rather than taken from the bot's minute-old picture: "holding" moves with the price, and DEX paid
// is read from DexScreener's own order records (the bot only checks the coins its gem rules look at).
const RULES = {
  holding: "Over $100K traded in 24 hours, and within 25% of its high since the scan.",
  paid: "A paid DexScreener profile. A team spending money, not a sign it's safe.",
  fomo: "FOMO traders holding it, most first, where the smart-money check looked.",
  dev: "A dev Trackback found and trusts.",
  lows: "At the bottom of a range it has held, or a zigzag floor it has bounced off, in the last 24 hours.",
  smart: "Wallets and FOMO traders with a winning record bought, in the last 24 hours.",
  gems: "Passed Trackback's gem checks in the last 24 hours.",
};
const CHIP = { holding: "Holding", paid: "DEX paid", fomo: "FOMO holders", dev: "Doxxed dev", lows: "Lows", smart: "Smart money", gems: "Gems" };
const EMPTY = {
  holding: "None of today's coins is near its high with that much trading.",
  paid: "None of today's coins has a paid profile.",
  fomo: "None of today's coins has been through the FOMO check yet.",
  dev: "No dev found for today's coins yet.",
  lows: "No coin back at its lows in the last 24 hours.",
  smart: "No smart-money buying in the last 24 hours.",
  gems: "No gem calls in the last 24 hours.",
};
const paidCache = store.get("paid", {});
const paidOf = (c) => (c.dexPaid ? { paid: true, since: c.dexPaid.since } : paidCache[c.id]?.paid ? paidCache[c.id] : null);
function liveSections() {
  const d = state.data, today = d.today.map((id) => state.byId.get(id)).filter(Boolean);
  const peak = (c) => Math.max(c.peakPrice ?? 0, priceOf(c));
  return {
    ...d.sections,
    holding: today.filter((c) => c.vol24 >= 100_000 && peak(c) > 0 && priceOf(c) >= 0.75 * peak(c)).sort((a, b) => b.vol24 - a.vol24).map((c) => c.id),
    paid: today.filter((c) => paidOf(c)).sort((a, b) => (paidOf(b).since ?? 0) - (paidOf(a).since ?? 0)).map((c) => c.id),
  };
}
/** Today's coins against DexScreener's order records, a few at a time; a paid profile is remembered, unpaid for an hour. */
async function checkPaid() {
  const now = Date.now();
  const todo = (state.data?.today ?? []).map((id) => state.byId.get(id)).filter((c) => c && !c.dexPaid && !(paidCache[c.id] && (paidCache[c.id].paid || now - paidCache[c.id].at < H))).slice(0, 60);
  if (!todo.length) { state.paidChecked = true; return; }
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async (c) => {
      try {
        const r = await fetch(`https://api.dexscreener.com/orders/v1/${encodeURIComponent(c.chain)}/${encodeURIComponent(c.id)}`, { cache: "no-store" });
        if (!r.ok) return;
        const j = await r.json();
        const o = (j?.orders ?? []).find((x) => x.type === "tokenProfile" && x.status === "approved");
        paidCache[c.id] = { paid: Boolean(o), since: o?.paymentTimestamp ?? null, at: now };
      } catch {}
    }));
  }
  const keys = Object.keys(paidCache);
  if (keys.length > 800) for (const k of keys.slice(0, keys.length - 800)) delete paidCache[k];
  store.set("paid", paidCache);
  state.paidChecked = true;
  if (state.view === "today") render({ quiet: true });
}
/** The one fact a row shows under its ticker, chosen by what the list is about. */
function sectionFact(sec, c) {
  if (sec === "all") return `<span data-mc="${esc(c.id)}">${moneyShort(mcapOf(c))}</span> market cap`;
  if (sec === "holding") return esc(`${Math.min(100, Math.round((priceOf(c) / Math.max(c.peakPrice ?? 0, priceOf(c))) * 100))}% of its high, ${moneyShort(c.vol24)} traded`);
  if (sec === "paid") { const p = paidOf(c); return esc(p?.since ? `Profile paid ${ago(p.since)}` : "Paid DexScreener profile"); }
  if (sec === "fomo") return esc(`${c.fomo.holders} FOMO trader${c.fomo.holders === 1 ? "" : "s"} holding`);
  if (sec === "dev") return esc(`@${c.dev.handle}`);
  const k = latestCall(c.id, sec);
  return esc(k ? cap1(shortLabel(k.label)) : chainName(c.chain));
}

// ── Today ─────────────────────────────────────────────────────────────────
function viewToday() {
  const d = state.data, today = d.today.map((id) => state.byId.get(id)).filter(Boolean);
  const sections = liveSections();
  const counts = Object.fromEntries(d.sectionsInfo.map((s) => [s.id, (sections[s.id] ?? []).length]));
  const order = ["all", ...d.sectionsInfo.map((s) => s.id).sort((a, b) => Number(!counts[a]) - Number(!counts[b]))];
  const f = order.includes(state.filter) ? state.filter : "all";
  const chips = order.map((id) => { const n = id === "all" ? today.length : counts[id]; return `<button class="chip" data-filter="${id}" aria-pressed="${id === f}" data-empty="${!n}">${id === "all" ? "All" : esc(CHIP[id] ?? id)}<span>${n}</span></button>`; }).join("");
  const list = f === "all" ? [...today].sort((a, b) => (sinceOf(b) ?? 0) - (sinceOf(a) ?? 0)) : (sections[f] ?? []).map((id) => state.byId.get(id)).filter(Boolean);
  const SHOW = 15, open = state.open[f];
  const rows = (open ? list : list.slice(0, SHOW)).map((c) => coinRow(c, sectionFact(f, c))).join("");
  const more = list.length > SHOW ? `<button class="more" data-more="${esc(f)}" aria-expanded="${open ? "true" : "false"}">${open ? "Show fewer" : `Show all ${list.length}`}</button>` : "";
  const none = list.length ? "" : `<p class="none">${esc(f === "paid" && !state.paidChecked ? "Checking DexScreener…" : f === "all" ? "Nothing scanned in the last 24 hours. Paste a contract in the group and Trackback starts watching it." : EMPTY[f])}</p>`;
  const priced = today.filter((c) => sinceOf(c) > 0), up = priced.filter((c) => sinceOf(c) >= 1).length, down = priced.length - up;
  const day = priced.length >= 2 ? `<div class="day" role="img" aria-label="${up} up and ${down} down since the scan"><div class="day-bar">${up ? `<i class="g" style="flex:${up}"></i>` : ""}${down ? `<i class="r" style="flex:${down}"></i>` : ""}</div><div class="day-legend"><span><b class="up">${up} up</b> since the scan</span><span><b class="down">${down} down</b></span></div></div>` : "";
  return `<div class="head"><h1>Today</h1><p>${today.length} coin${today.length === 1 ? "" : "s"} scanned in the last 24 hours</p>${day}</div><div class="chips" role="group" aria-label="Show">${chips}</div>${f === "all" ? "" : `<p class="rule">${esc(RULES[f] ?? "")}</p>`}${list.length ? `<div class="list-head"><span>Coin</span><span>Since scan</span></div>` : ""}<div class="list">${rows}</div>${more}${none}`;
}

// ── Alerts ────────────────────────────────────────────────────────────────
function viewAlerts() {
  const calls = state.data.calls ?? [];
  const kinds = [["all", "All"], ["lows", "Lows"], ["smart", "Smart money"], ["gems", "Gems"], ["other", "Other"]];
  const keep = (k) => state.kind === "all" || (state.kind === "other" ? !k.section : k.section === state.kind);
  const list = calls.filter(keep);
  const todayKey = new Date().toDateString(), yKey = new Date(Date.now() - 24 * H).toDateString();
  const groups = [];
  for (const k of list) {
    const key = new Date(k.t).toDateString(), name = key === todayKey ? "Today" : key === yKey ? "Yesterday" : "Earlier";
    if (!groups.length || groups.at(-1).name !== name) groups.push({ name, items: [] });
    groups.at(-1).items.push(k);
  }
  const chips = kinds.map(([id, label]) => { const n = id === "all" ? calls.length : calls.filter((k) => (id === "other" ? !k.section : k.section === id)).length; return `<button class="chip" data-kind="${id}" aria-pressed="${state.kind === id}" data-empty="${!n}">${label}<span>${n}</span></button>`; }).join("");
  const body = groups.length ? groups.map((g) => `<div class="list-head"><span>${g.name}</span><span>Since the call</span></div><div class="list">${g.items.map((k) => {
    const c = state.byId.get(k.id); if (!c) return "";
    const x = k.price > 0 ? priceOf(c) / k.price : NaN;
    return `<button class="row" data-open="${esc(c.id)}" data-id="${esc(c.id)}">${logoHtml(c)}<span class="row-main"><span class="sym">$${esc(c.symbol)}</span><span class="meta">${esc(cap1(shortLabel(k.label)))}</span></span><span class="spark-slot" data-spark="${esc(c.id)}" data-at="${k.t}" data-base="${k.price}">${sparkSvg(c, k.t, k.price)}</span><span class="end"><span class="move ${x >= 1 ? "up" : "down"}" data-after="${esc(c.id)}" data-from="${k.price}">${moveText(x)}</span><span class="when">${esc(ageShort(k.t))} ago</span></span></button>`;
  }).join("")}</div>`).join("") : `<p class="none">${state.kind === "all" ? "No calls on the group's coins in the last 48 hours." : "None of this kind in the last 48 hours."}</p>`;
  return `<div class="head"><h1>Alerts</h1><p>Every call on the group's coins in the last 48 hours</p></div><div class="chips" role="group" aria-label="Show">${chips}</div>${body}`;
}

// ── Record ────────────────────────────────────────────────────────────────
const RECORD = [
  { title: "Back at its range bottom, hourly", verdict: "Better than chance", v: "up", sample: "164 dips, 11–29 Oct, against coins of the same age and size", rows: [["Rose 50% before halving", 43, 27], ["Halved first", 29, 33]], note: "Better than chance, not proven yet." },
  { title: "Range bottom on the 4-hour chart, $100–300K", verdict: "Better than chance", v: "up", sample: "Replayed on 2,046 coins, 19 Sep to 17 Oct", rows: [["Rose 50% before halving", 43, 32]], note: "Only at this size. Smaller and bigger coins did no better than any coin." },
  { title: "Dev found early, under $1M", verdict: "Promising", v: "fog", sample: "19 coins, 17–24 Oct, against coins without a dev found", rows: [["Rose 50% before halving", 42, 23], ["Halved first", 21, 48]], note: "A small sample. Devs found late, after a run, showed no edge." },
  { title: "Accumulating, with a dev found", verdict: "No edge yet", v: "fog", sample: "36 heads-ups to 30 Oct, against the same alert without a dev", rows: [["Reached 2× within 3 days", 19, 18], ["Halved within a day", 3, 11]], note: "No better at running, but far less likely to halve." },
  { title: "Holding after a run", verdict: "Not working", v: "down", sample: "607 coins, to 26 Oct", rows: [["Rose 50% before halving", 32, null], ["Halved first", 39, null]], note: "Lost money on paper in both halves of the test. Under review." },
];
function meterHtml([label, ours, base]) {
  return `<div class="meter"><div class="k">${esc(label)}</div><div class="meter-row"><div class="meter-track"><div class="meter-fill" style="width:${ours}%;background:var(--paper)"></div></div><span class="meter-val">${ours}%</span></div>${base == null ? "" : `<div class="meter-row"><div class="meter-track"><div class="meter-fill" style="width:${base}%;background:var(--dim)"></div></div><span class="meter-val fog">${base}%</span></div>`}</div>`;
}
function viewRecord() {
  return `<div class="head"><h1>Track record</h1><p>Each kind of call against coins like it, over the same days</p></div><div class="legend"><span><i style="background:var(--paper)"></i>Trackback's call</span><span><i style="background:var(--dim)"></i>Coins like it</span></div>${RECORD.map((r) => `<section class="rec"><div class="rec-head"><h2>${esc(r.title)}</h2><span class="${r.v}">${esc(r.verdict)}</span></div><p>${esc(r.sample)}</p>${r.rows.map(meterHtml).join("")}<p class="rec-note">${esc(r.note)}</p></section>`).join("")}`;
}

// ── Coin ──────────────────────────────────────────────────────────────────
function viewCoin(id) {
  const c = state.byId.get(id);
  if (!c) return `<div class="empty"><h2>Not tracked any more</h2><p>Trackback stopped watching this coin.</p></div>`;
  const s = scaleOf(c), group = groupName(state.data.group.title);
  const named = c.name && c.name.toLowerCase() !== String(c.symbol).toLowerCase() ? `${c.name}, ` : "";
  const sub = `${named}${chainName(c.chain)}`;
  const ranges = [["scan", "Since scan"], ["1d", "24 hours"], ["3d", "3 days"]].map(([k, l]) => `<button data-tf="${k}" aria-pressed="${state.tf === k}">${l}</button>`).join("");
  const peak = peakCap(c), scanCap = c.scanPrice > 0 ? c.scanPrice * s : c.scanMcap;
  const top10 = c.audit?.top10 != null ? Math.round(c.audit.top10 * 100) : null;
  const liqShare = c.liq > 0 && mcapOf(c) > 0 ? c.liq / mcapOf(c) : null;
  const stats = [
    ["At the scan", money(scanCap), clock(c.scannedAt)],
    ["Highest since", money(peak), !(scanCap > 0) ? "" : peak / scanCap < 1.005 ? "Never above the scan" : `${moveText(peak / scanCap)} over the scan`],
    ["Traded, 24 hours", money(c.vol24), ""],
    ["Liquidity", money(c.liq), liqShare == null ? "" : liqShare < 0.01 ? "Under 1% of market cap" : `${Math.round(liqShare * 100)}% of market cap`],
    ["Top 10 wallets", top10 == null ? "Not checked" : `${top10}%`, top10 == null ? "" : "Of supply, pools left out", top10 >= 35 ? "down" : top10 == null ? "fog" : ""],
    ["Launched", c.launchedAt ? cap1(ago(c.launchedAt)) : "—", ""],
  ].map(([k, v, note, cls = ""]) => `<div class="stat"><div class="k">${esc(k)}</div><div class="v ${cls}">${esc(v)}</div>${note ? `<div class="s">${esc(note)}</div>` : ""}</div>`).join("");
  const events = [{ t: c.scannedAt, title: `Scanned in ${group}`, price: c.scanPrice, mcap: scanCap, scan: true }, ...callsOf(id).map((k) => ({ t: k.t, title: cap1(k.label), price: k.price, mcap: k.mcap }))].sort((a, b) => a.t - b.t);
  const story = events.map((e) => { const x = e.price > 0 ? priceOf(c) / e.price : NaN; return `<li class="ev${e.scan ? " scan" : ""}"><i class="ev-dot" aria-hidden="true"></i><div class="ev-main"><div class="ev-title">${esc(e.title)}</div><div class="ev-meta">${esc(clock(e.t))}, at ${esc(money(e.mcap))}</div></div><span class="move ${x >= 1 ? "up" : "down"}" data-after="${esc(c.id)}" data-from="${e.price}">${moveText(x)}</span></li>`; }).join("");
  const flags = c.audit?.flags ?? [], paid = paidOf(c), paidKnown = paid || paidCache[c.id];
  const checks = [
    ["Dev", c.dev ? `<button class="link" data-x="${esc(c.dev.handle)}">@${esc(c.dev.handle)}</button>` : "Not found yet", c.dev ? cap1(c.dev.how ?? "") : "", c.dev ? "ok" : "none"],
    ["FOMO traders", c.fomo ? `${c.fomo.holders} holding` : "Not checked", c.fomo ? "Each with $50 or more in it" : "", c.fomo ? "ok" : "none"],
    ["Contract", flags.length ? `${flags.length} warning${flags.length === 1 ? "" : "s"}` : c.audit ? "No warnings found" : "Not checked yet", flags.join(". "), flags.length ? "warn" : c.audit ? "ok" : "none"],
    ["DEX profile", paid ? "Paid" : paidKnown ? "Not paid" : "Not checked", paid?.since ? `Paid ${ago(paid.since)}` : "", paid ? "ok" : "none"],
  ].map(([k, v, note, kind]) => `<div class="check-row"><span class="glyph g-${kind}">${ICON[kind]}</span><div class="check-main"><div class="check-top"><span class="k">${esc(k)}</span><span class="v">${v.startsWith("<button") ? v : esc(v)}</span></div>${note ? `<div class="s">${esc(note)}</div>` : ""}</div></div>`).join("");
  return `<div class="coin-head">${logoHtml(c, "logo big")}<div class="coin-name"><h1>$${esc(c.symbol)}</h1><div class="meta">${esc(sub)}</div></div></div>
  <div class="quote"><div class="quote-label">Market cap<span class="live-tag" data-live hidden><i aria-hidden="true"></i>Live</span></div><div class="quote-big" data-quote="${esc(c.id)}">${money(mcapOf(c))}</div><div class="quote-sub" data-quote-sub></div></div>
  <div class="chart" data-chart="${esc(c.id)}" role="img" aria-label="$${esc(c.symbol)} market cap since the scan. Drag along it to see any moment."></div>
  <div class="chart-bar"><div class="range" role="group" aria-label="Chart range">${ranges}</div><div class="ct" role="group" aria-label="Chart type"><button data-ct="line" aria-pressed="${state.ct !== "candles"}" aria-label="Line">${ICON.line}</button><button data-ct="candles" aria-pressed="${state.ct === "candles"}" aria-label="Candles">${ICON.candles}</button></div></div>
  <h2 class="section-title">In ${esc(group)}</h2><ol class="story">${story}</ol>
  <h2 class="section-title">Numbers</h2><div class="stats">${stats}</div>
  <h2 class="section-title">Checks</h2><div class="checks">${checks}</div>`;
}
/** The highest market cap since the scan: the bot's own peak, any candle's high since, or now. */
function peakCap(c) {
  const s = scaleOf(c), wick = Math.max(0, ...(state.data.candles?.[c.id] ?? []).filter((r) => r[0] * 1000 + H > c.scannedAt).map((r) => r[2] || 0));
  return Math.max(c.peakPrice ?? 0, wick, priceOf(c)) * s;
}
function rangeFrom(c) {
  const now = Date.now();
  return state.tf === "1d" ? now - 24 * H : state.tf === "3d" ? now - 72 * H : c.scannedAt - Math.max(3 * H, 0.3 * (now - c.scannedAt));
}
/** The header's number: the live market cap, or the moment under the finger while the chart is dragged. */
function setQuote(c, p = null) {
  const big = $("[data-quote]"), sub = $("[data-quote-sub]");
  if (!big || !c) return;
  const base = c.scanPrice * scaleOf(c);
  if (!p) {
    const text = money(mcapOf(c));
    if (big.textContent !== text && big.dataset.ticked && !big.dataset.held && live(c)?.prev != null) flash(big, priceOf(c) >= live(c).prev);
    big.textContent = text; delete big.dataset.held;
    if (live(c)) big.dataset.ticked = "1";
    const x = sinceOf(c);
    sub.innerHTML = `<b class="${x >= 1 ? "up" : "down"}">${moveText(x)}</b> since the group scanned it, ${esc(ago(c.scannedAt))}`;
    const tag = $("[data-live]"); if (tag) tag.hidden = !live(c);
    return;
  }
  big.textContent = money(p[1]); big.dataset.held = "1";
  const x = p[1] / base, call = callsOf(c.id).find((k) => Math.abs(k.t - p[0]) < 30 * 60_000);
  if (Math.abs(p[0] - c.scannedAt) < 60_000) sub.innerHTML = `The group scanned it, ${esc(clock(p[0]))}`;
  else sub.innerHTML = `<b class="${x >= 1 ? "up" : "down"}">${moveText(x)}</b> ${p[0] < c.scannedAt ? "against the scan price" : "since the scan"}, ${esc(clock(p[0]))}${call ? `. ${esc(cap1(shortLabel(call.label)))}` : ""}`;
}
/** The coin's chart, as a line or as candles (the viewer's choice, remembered). Either way: grey before the scan, the scan
 *  price dashed with a ring where it happened, the high and low named where they were reached, Trackback's calls as dots,
 *  and the header following a finger dragged along it. */
function drawChart() {
  const host = $("[data-chart]");
  if (!host) return;
  const c = state.byId.get(host.dataset.chart);
  if (!c) return;
  host.dataset.drawn = String(live(c)?.at ?? 0);
  return state.ct === "candles" ? drawCandles(host, c) : drawLine(host, c);
}
const CH = { H: 236, PX: 16, PY: 30 };
const anchorAt = (px, W) => (px < 56 ? ["start", Math.max(px, 4)] : px > W - 56 ? ["end", Math.min(px, W - 4)] : ["middle", px]);
/** The scan's mark: a ring on the dashed scan price, named; or, when the scan is older than the chart, the dashed line named. */
function scanMark(rx, ry, inView, base, W, labels, blocked = () => false) {
  if (!inView) return `<text x="${CH.PX}" y="${(ry > CH.PY + 14 ? ry - 7 : ry + 16).toFixed(1)}" class="sl-note">Scan price, ${esc(moneyShort(base))}</text>`;
  const [a, lx] = anchorAt(rx, W), x0 = a === "start" ? lx : a === "end" ? lx - 48 : lx - 24, x1 = x0 + 48;
  const free = (ly) => ly > 12 && ly < CH.H - 4 && !blocked(x0, x1, ly - 10, ly + 2) && !labels.some((l) => Math.abs(l.lx - rx) < 60 && Math.abs(l.ly - ly) < 14);
  const ly = [ry - 12, ry + 22].find(free);
  return `${ly == null ? "" : `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${a}" class="sl-note">Scanned</text>`}<circle cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" r="4.5" class="sl-ring"/>`;
}
const cursorSvg = () => `<g class="cursor" visibility="hidden"><path d="M0 ${CH.PY - 10}V${CH.H - CH.PY + 14}" class="cursor-line"/><circle r="5.5" class="cursor-dot"/><text y="${CH.PY - 16}" class="cursor-hl"></text></g>`;
/** Dragging along the chart: the nearest point under the finger, its moment in the header, a light tick for each step. */
function scrubbing(host, W, c, items) {
  const svg = $("svg", host), cur = $(".cursor", svg), line = $(".cursor-line", cur), dot = $(".cursor-dot", cur), tag = $(".cursor-hl", cur);
  let last = null;
  const pick = (clientX) => {
    const r = host.getBoundingClientRect(), px = ((clientX - r.left) / r.width) * W;
    let best = items[0];
    for (const it of items) if (Math.abs(it.px - px) < Math.abs(best.px - px)) best = it;
    return best;
  };
  const show = (it) => {
    if (it === last) return;
    last = it;
    line.setAttribute("transform", `translate(${it.px.toFixed(1)} 0)`);
    dot.setAttribute("cx", it.px.toFixed(1)); dot.setAttribute("cy", it.py.toFixed(1));
    // A candle's high and low ride on top of the cursor, so the header above never changes height mid-drag.
    tag.textContent = it.hl ? `High ${moneyShort(it.hl[0])}, low ${moneyShort(it.hl[1])}` : "";
    const [a, tx] = anchorAt(it.px, W);
    tag.setAttribute("x", tx.toFixed(1)); tag.setAttribute("text-anchor", a);
    cur.setAttribute("visibility", "visible");
    setQuote(c, it.p);
    haptic.pick();
  };
  const end = () => { if (!state.scrubbing) return; state.scrubbing = false; last = null; cur.setAttribute("visibility", "hidden"); setQuote(c, null); };
  host.onpointerdown = (e) => { state.scrubbing = true; try { host.setPointerCapture(e.pointerId); } catch {} show(pick(e.clientX)); };
  host.onpointermove = (e) => { if (state.scrubbing || e.pointerType === "mouse") { state.scrubbing = true; show(pick(e.clientX)); } };
  host.onpointerup = host.onpointercancel = host.onpointerleave = end;
}
function drawLine(host, c) {
  const s = scaleOf(c), at = c.scannedAt, base = c.scanPrice * s;
  const pts = seriesOf(c, [at, c.scanPrice]);
  const W = Math.max(280, Math.round(host.clientWidth)), { H: HGT, PX, PY } = CH;
  const g = scanLine(pts, { from: rangeFrom(c), at, base, w: W, h: HGT, padX: PX, padY: PY, stroke: 2, wash: 0.22 });
  if (!g) { host.innerHTML = `<p class="chart-none">Not enough prices yet for a chart.</p>`; return; }
  const post = g.vis;
  // The high and low it reached in view, wicks included (the line itself joins hourly closes); the high since the scan
  // is the same figure the Numbers below show.
  const now = Date.now(), tOf = (r) => Math.min(r[0] * 1000 + H, now - 1);
  const inView = (state.data.candles?.[c.id] ?? []).filter((r) => r[2] > 0 && r[3] > 0 && tOf(r) >= g.t0);
  const hiR = inView.reduce((a, b) => (!a || b[2] > a[2] ? b : a), null), loR = inView.reduce((a, b) => (!a || b[3] < a[3] ? b : a), null);
  const lineHi = post.reduce((a, b) => (b[1] > a[1] ? b : a)), lineLo = post.reduce((a, b) => (b[1] < a[1] ? b : a));
  let hiP = hiR && hiR[2] * s >= lineHi[1] ? [tOf(hiR), hiR[2] * s] : lineHi;
  const loP = loR && loR[3] * s <= lineLo[1] ? [tOf(loR), loR[3] * s] : lineLo;
  if (at >= g.t0 && hiP[0] >= at && peakCap(c) > hiP[1]) hiP = [hiP[0], peakCap(c)];
  const label = (p, above) => { const [a, lx] = anchorAt(g.x(p[0]), W), ly = g.y(valueAt(post, p[0])); return { a, lx, ly: above ? ly - 11 : ly + 19, text: moneyShort(p[1]) }; };
  const labels = [label(hiP, true), ...(Math.abs(g.y(valueAt(post, loP[0])) - g.y(valueAt(post, hiP[0]))) > 24 ? [label(loP, false)] : [])];
  const crosses = (x0, x1, y0, y1) => {
    for (let px = x0; px <= x1; px += 3) {
      const t = g.t0 + ((px - PX) / (W - 2 * PX)) * (g.t1 - g.t0);
      if (t < g.t0 || t > g.t1) continue;
      const yy = g.y(valueAt(post, t));
      if (yy >= y0 - 3 && yy <= y1 + 3) return true;
    }
    return false;
  };
  const ring = scanMark(g.x(at), g.yb, at >= g.t0, base, W, labels, crosses);
  const dots = callsOf(c.id).filter((k) => k.t >= g.t0 && k.t <= g.t1).map((k) => `<circle cx="${g.x(k.t).toFixed(1)}" cy="${g.y(valueAt(post, k.t)).toFixed(1)}" r="3.5" class="sl-call"/>`).join("");
  const ex = g.x(g.end[0]).toFixed(1), ey = g.y(g.end[1]).toFixed(1), tone = g.up ? "fill-up" : "fill-dn";
  host.innerHTML = `<svg viewBox="0 0 ${W} ${HGT}" width="${W}" height="${HGT}" aria-hidden="true">${g.svg}
    ${labels.map((l) => `<text x="${l.lx.toFixed(1)}" y="${l.ly.toFixed(1)}" text-anchor="${l.a}" class="sl-note">${esc(l.text)}</text>`).join("")}
    ${ring}${dots}
    <circle cx="${ex}" cy="${ey}" r="4" class="${tone} sl-ping"/><circle cx="${ex}" cy="${ey}" r="4" class="${tone}"/>${cursorSvg()}</svg>`;
  scrubbing(host, W, c, post.map((p) => ({ px: g.x(p[0]), py: g.y(p[1]), p })));
}
/** The coin's candles in view, in market cap: hourly, or 4-hourly past a day and a half; the live price closes the newest. */
function candlesOf(c, from) {
  const s = scaleOf(c), now = Date.now();
  let rows = (state.data.candles?.[c.id] ?? []).filter((r) => r[1] > 0 && r[2] > 0 && r[3] > 0 && r[4] > 0 && r[0] * 1000 + H > from)
    .map((r) => [r[0] * 1000, r[1] * s, r[2] * s, r[3] * s, r[4] * s]);
  let step = H;
  if (rows.length && now - Math.max(from, rows[0][0]) > 36 * H) {
    step = 4 * H;
    const out = new Map();
    for (const r of rows) {
      const k = Math.floor(r[0] / step) * step, b = out.get(k);
      if (!b) out.set(k, [k, r[1], r[2], r[3], r[4]]);
      else { b[2] = Math.max(b[2], r[2]); b[3] = Math.min(b[3], r[3]); b[4] = r[4]; }
    }
    rows = [...out.values()];
  }
  const last = rows.at(-1), m = mcapOf(c);
  if (last && m > 0) {
    if (now - last[0] < step) { last[4] = m; last[2] = Math.max(last[2], m); last[3] = Math.min(last[3], m); }
    else rows.push([Math.floor(now / step) * step, last[4], Math.max(last[4], m), Math.min(last[4], m), m]);
  }
  return { rows, step };
}
function drawCandles(host, c) {
  const s = scaleOf(c), at = c.scannedAt, base = c.scanPrice * s, now = Date.now();
  const { rows, step } = candlesOf(c, rangeFrom(c));
  if (rows.length < 2 || !(base > 0)) { host.innerHTML = `<p class="chart-none">Not enough candles yet for a chart.</p>`; return; }
  const W = Math.max(280, Math.round(host.clientWidth)), { H: HGT, PX, PY } = CH;
  const t0 = rows[0][0], t1 = rows.at(-1)[0] + step;
  const x = (t) => PX + ((t - t0) / (t1 - t0)) * (W - 2 * PX);
  let lo = Math.min(base, ...rows.map((r) => r[3])), hi = Math.max(base, ...rows.map((r) => r[2]));
  if (hi - lo < hi * 0.004) { hi *= 1.01; lo *= 0.99; }
  const y = (v) => PY + ((hi - v) / (hi - lo)) * (HGT - 2 * PY);
  const slot = ((W - 2 * PX) * step) / (t1 - t0), bw = Math.max(1.5, Math.min(9, slot * 0.64));
  const parts = { pre: ["", ""], up: ["", ""], dn: ["", ""] };
  const items = rows.map((r) => {
    const cx = x(r[0] + step / 2), kind = r[0] + step <= at ? "pre" : r[4] >= r[1] ? "up" : "dn";
    const top = y(Math.max(r[1], r[4])), h = Math.max(1, Math.abs(y(r[1]) - y(r[4])));
    parts[kind][0] += `M${cx.toFixed(1)} ${y(r[2]).toFixed(1)}V${y(r[3]).toFixed(1)}`;
    parts[kind][1] += `M${(cx - bw / 2).toFixed(1)} ${top.toFixed(1)}h${bw.toFixed(1)}v${h.toFixed(1)}h${(-bw).toFixed(1)}z`;
    return { px: cx, py: y(r[4]), p: [Math.min(r[0] + step, now), r[4]], hl: [r[2], r[3]], r };
  });
  const hiR = rows.reduce((a, b) => (b[2] > a[2] ? b : a)), loR = rows.reduce((a, b) => (b[3] < a[3] ? b : a));
  const label = (r, v, above) => { const [a, lx] = anchorAt(x(r[0] + step / 2), W); return { a, lx, ly: above ? y(v) - 9 : y(v) + 17, text: moneyShort(v) }; };
  const labels = [label(hiR, hiR[2], true), ...(loR !== hiR ? [label(loR, loR[3], false)] : [])];
  const hits = (x0, x1, y0, y1) => items.some((it) => it.px >= x0 - bw && it.px <= x1 + bw && y(it.r[2]) <= y1 + 2 && y(it.r[3]) >= y0 - 2);
  const yb = y(base), ring = scanMark(x(at), yb, at >= t0, base, W, labels, hits);
  const dots = callsOf(c.id).filter((k) => k.t >= t0 && k.t <= t1).map((k) => {
    const r = rows.find((q) => k.t >= q[0] && k.t < q[0] + step) ?? rows.at(-1);
    return `<circle cx="${x(r[0] + step / 2).toFixed(1)}" cy="${(y(r[2]) - 7).toFixed(1)}" r="3" class="sl-call"/>`;
  }).join("");
  host.innerHTML = `<svg viewBox="0 0 ${W} ${HGT}" width="${W}" height="${HGT}" aria-hidden="true">
    <path d="M${PX} ${yb.toFixed(1)}H${W - PX}" class="sl-base"/>
    <path d="${parts.pre[0]}" class="cd-wick pre"/><path d="${parts.pre[1]}" class="cd-body pre"/>
    <path d="${parts.up[0]}" class="cd-wick up"/><path d="${parts.up[1]}" class="cd-body up"/>
    <path d="${parts.dn[0]}" class="cd-wick dn"/><path d="${parts.dn[1]}" class="cd-body dn"/>
    ${labels.map((l) => `<text x="${l.lx.toFixed(1)}" y="${l.ly.toFixed(1)}" text-anchor="${l.a}" class="sl-note">${esc(l.text)}</text>`).join("")}
    ${ring}${dots}${cursorSvg()}</svg>`;
  scrubbing(host, W, c, items);
}

// ── Shell and render ──────────────────────────────────────────────────────
function shell() {
  document.getElementById("app").innerHTML = `
  <header class="nav" id="nav"><div class="nav-in"><div id="nav-left"></div><div class="nav-title" id="nav-title" aria-hidden="true"></div><button class="icon-btn press" id="search-btn" aria-label="Search coins">${ICON.search}</button></div></header>
  <main id="view" tabindex="-1"></main>
  <nav class="tabs" id="tabs" aria-label="Sections">
    <button class="tab" data-tab="today">${ICON.today}Today</button>
    <button class="tab" data-tab="alerts">${ICON.alerts}Alerts</button>
    <button class="tab" data-tab="record">${ICON.record}Record</button>
  </nav>
  <div class="dock" id="dock" aria-hidden="true"></div>
  <div class="notice" id="notice" role="status" aria-live="polite"></div>`;
  addEventListener("scroll", () => $("#nav")?.classList.toggle("scrolled", scrollY > 28), { passive: true });
  addEventListener("resize", () => drawChart(), { passive: true });
  document.addEventListener("click", onClick);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { refreshGroup(); refreshLive(); } });
}
function navLeft() {
  // In Telegram its own back button (top left) does this; a second one in the page would be noise.
  if (state.view === "coin") return tg?.initData && tg?.BackButton ? "" : `<button class="back-btn" id="back" aria-label="Back">${ICON.back}${esc({ today: "Today", alerts: "Alerts", record: "Record" }[state.from] ?? "Back")}</button>`;
  const g = state.groups.find((x) => x.id === state.groupId);
  const many = state.groups.length > 1;
  return `<button class="group-btn${many ? " press" : ""}" id="group-btn" ${many ? "" : 'aria-disabled="true"'} aria-label="${many ? "Switch group" : "Group"}"><img src="logo.jpg" alt=""><span>${esc(g?.title ? groupName(g.title) : "Trackback")}</span>${many ? ICON.chevronDown : ""}</button>`;
}
function render({ quiet = false, transition = null } = {}) {
  if (!state.data) return;
  const view = $("#view");
  const y = scrollY;
  const html = state.view === "coin" ? viewCoin(state.coinId) : state.view === "alerts" ? viewAlerts() : state.view === "record" ? viewRecord() : viewToday();
  view.innerHTML = `<div class="${quiet ? "" : transition === "push" ? "push" : "enter"}">${html}</div>`;
  if (quiet) scrollTo(0, y);
  $("#nav-left").innerHTML = navLeft();
  const coin = state.view === "coin" ? state.byId.get(state.coinId) : null;
  $("#nav-title").textContent = coin ? `$${coin.symbol}` : { today: "Today", alerts: "Alerts", record: "Track record" }[state.view];
  for (const t of $$(".tab")) t.setAttribute("aria-current", t.dataset.tab === (state.view === "coin" ? state.from : state.view) ? "page" : "false");
  $("#tabs").classList.toggle("hidden", state.view === "coin");
  const dock = $("#dock");
  if (coin) dock.innerHTML = `<button class="btn btn-primary press" data-dex="${esc(coin.id)}">Open on DexScreener</button><button class="btn btn-plain btn-icon press" data-copy="${esc(coin.id)}" aria-label="Copy contract"><span class="swap">${ICON.copy}${ICON.done}</span></button>`;
  dock.classList.toggle("on", Boolean(coin)); dock.setAttribute("aria-hidden", String(!coin));
  if (tg?.BackButton && tg?.initData) state.view === "coin" ? tg.BackButton.show() : tg.BackButton.hide();
  if (coin) { setQuote(coin, null); requestAnimationFrame(drawChart); }
  for (const id of Object.keys(state.logos)) paintLogo(id);
  patchLive();
}
function go(view) {
  if (state.view === view) { scrollTo({ top: 0, behavior: "smooth" }); return; }
  haptic.pick();
  state.view = view;
  scrollTo(0, 0);
  render();
  refreshLive();
}
function openCoin(id) {
  haptic.tap();
  state.from = state.view === "coin" ? state.from : state.view;
  state.view = "coin"; state.coinId = id; state.tf = "scan"; state.scrubbing = false;
  state.scrollFrom = scrollY;
  scrollTo(0, 0);
  render({ transition: "push" });
  refreshLive([id]);
}
function goBack() {
  if ($(".search")) return closeSearch();
  if ($(".sheet")) return closeSheet();
  if (state.view !== "coin") return;
  state.view = state.from;
  render({ quiet: true });
  scrollTo(0, state.scrollFrom ?? 0);
}
function note(text) {
  const n = $("#notice");
  n.textContent = text; n.classList.add("on");
  clearTimeout(note.t); note.t = setTimeout(() => n.classList.remove("on"), 1800);
}
function openOut(url) { haptic.tap(); tg?.openLink ? tg.openLink(url) : open(url, "_blank", "noopener"); }
function onClick(e) {
  const t = e.target.closest("button, a");
  if (!t) return;
  const d = t.dataset;
  if (d.tab) return go(d.tab);
  if (d.open) return openCoin(d.open);
  if (d.filter) { if (state.filter !== d.filter) { haptic.pick(); state.filter = d.filter; render({ quiet: true }); refreshLive(); } return; }
  if (d.more) { haptic.pick(); state.open[d.more] = !state.open[d.more]; render({ quiet: true }); refreshLive(); return; }
  if (d.kind) { if (state.kind !== d.kind) { haptic.pick(); state.kind = d.kind; render({ quiet: true }); refreshLive(); } return; }
  if (d.ct) { if (state.ct !== d.ct) { haptic.pick(); state.ct = d.ct; store.set("chart", d.ct); for (const b of $$("[data-ct]")) b.setAttribute("aria-pressed", String(b.dataset.ct === d.ct)); drawChart(); } return; }
  if (d.tf) { if (state.tf !== d.tf) { haptic.pick(); state.tf = d.tf; for (const b of $$("[data-tf]")) b.setAttribute("aria-pressed", String(b.dataset.tf === d.tf)); drawChart(); } return; }
  if (d.dex) { const c = state.byId.get(d.dex); return openOut(c?.url && /^https:\/\/dexscreener\.com\//.test(c.url) ? c.url : `https://dexscreener.com/${encodeURIComponent(c.chain)}/${encodeURIComponent(c.id)}`); }
  if (d.x) return openOut(`https://x.com/${encodeURIComponent(d.x)}`);
  if (d.copy) {
    navigator.clipboard?.writeText(d.copy).then(() => { haptic.ok(); t.classList.add("done"); clearTimeout(t._t); t._t = setTimeout(() => t.classList.remove("done"), 1600); note("Contract copied"); }, () => note(d.copy));
    return;
  }
  if (t.id === "back") return goBack();
  if (t.id === "search-btn") return openSearch();
  if (t.id === "group-btn" && state.groups.length > 1) return openSheet();
}

// ── Search ────────────────────────────────────────────────────────────────
function openSearch() {
  haptic.tap();
  const el = document.createElement("div");
  el.className = "search";
  el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Search coins");
  el.innerHTML = `<div class="search-bar"><label class="field"><span class="sr">Search coins</span>${ICON.search.replace('width="21" height="21"', 'width="17" height="17"').replace('stroke="currentColor"', 'stroke="var(--fog)"')}<input type="search" id="q" placeholder="Ticker, name or contract" autocomplete="off" spellcheck="false" enterkeyhint="search"><button class="icon-btn" id="q-clear" aria-label="Clear" style="width:28px;height:28px;color:var(--fog);display:none">${ICON.clear}</button></label><button class="text-btn" id="q-cancel">Cancel</button></div><div class="search-body" id="q-body"></div>`;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add("on"));
  if (tg?.initData) tg?.BackButton?.show();
  const input = $("#q", el);
  input.value = state.q;
  input.addEventListener("input", () => { state.q = input.value; drawSearch(); });
  input.addEventListener("keydown", (e) => { if (e.key === "Enter") { remember(input.value); input.blur(); } });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "q-cancel") return closeSearch();
    if (b.id === "q-clear") { state.q = ""; input.value = ""; drawSearch(); input.focus(); return; }
    if (b.dataset.recent != null) { state.q = b.dataset.recent; input.value = state.q; drawSearch(); return; }
    if (b.id === "recent-clear") { state.recent = []; store.set("recent", []); drawSearch(); return; }
    if (b.dataset.pick) { remember(state.q); const id = b.dataset.pick; closeSearch(true); openCoin(id); return; }
    if (b.dataset.copyq) { navigator.clipboard?.writeText(b.dataset.copyq).then(() => { haptic.ok(); b.textContent = "Copied"; }); }
  });
  drawSearch();
  setTimeout(() => input.focus(), 120);
}
function remember(q) {
  q = q.trim(); if (!q) return;
  state.recent = [q, ...state.recent.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, 6);
  store.set("recent", state.recent);
}
function drawSearch() {
  const body = $("#q-body"); if (!body) return;
  $("#q-clear").style.display = state.q ? "flex" : "none";
  const raw = state.q.trim(), q = raw.replace(/^\$/, "").toLowerCase();
  const title = esc(groupName(state.data?.group?.title));
  if (!q) {
    const rec = state.recent.length ? `<div class="list-head"><span>Recent</span><button class="text-btn" id="recent-clear" style="font-size:13px;min-height:24px">Clear</button></div><div class="list">${state.recent.map((r) => `<button class="row" data-recent="${esc(r)}" style="min-height:52px"><span class="fog" style="display:flex;width:40px;justify-content:center">${ICON.clock}</span><span class="row-main"><span class="sym" style="font-weight:400">${esc(r)}</span></span></button>`).join("")}</div>` : "";
    body.innerHTML = `${rec}<p class="rule" style="margin-top:${rec ? "18px" : "8px"}">Search every coin ${title} tracks, by ticker, name, contract or dev.</p>`;
    return;
  }
  const looksLikeContract = /^0x[0-9a-f]{40}$/i.test(raw) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw);
  const hits = (state.data?.coins ?? []).filter((c) => String(c.symbol).toLowerCase().startsWith(q) || String(c.name ?? "").toLowerCase().startsWith(q) || (q.length >= 4 && c.id.toLowerCase().includes(q)) || (q.startsWith("@") && c.dev && `@${c.dev.handle}`.toLowerCase().startsWith(q))).slice(0, 40);
  if (hits.length) {
    body.innerHTML = `<div class="list-head"><span>${hits.length} in ${title}</span><span>Since scan</span></div><div class="list">${hits.map((c) => coinRow(c, esc(`${chainName(c.chain)}${c.dev ? `, dev @${c.dev.handle}` : ""}`), `data-pick="${esc(c.id)}"`)).join("")}</div>`;
    for (const id of Object.keys(state.logos)) paintLogo(id);
    patchLive();
    return;
  }
  body.innerHTML = looksLikeContract
    ? `<div class="empty"><h2>Not tracked in ${title}</h2><p>Paste it in the group chat and Trackback starts watching it right away.</p><button class="btn btn-plain press" data-copyq="${esc(raw)}" style="margin:22px auto 0;min-height:44px;font-size:15px;border-radius:22px">Copy contract</button></div>`
    : `<div class="empty"><h2>No results for “${esc(raw)}”</h2><p>Try a ticker, a name or a contract address.</p></div>`;
}
function closeSearch(fast = false) {
  const el = $(".search"); if (!el) return;
  el.classList.remove("on");
  setTimeout(() => el.remove(), fast ? 0 : 220);
  if (state.view !== "coin") tg?.BackButton?.hide();
}

// ── Group sheet ───────────────────────────────────────────────────────────
function openSheet() {
  haptic.tap();
  const scrim = document.createElement("div"); scrim.className = "scrim";
  const sheet = document.createElement("div"); sheet.className = "sheet"; sheet.setAttribute("role", "dialog"); sheet.setAttribute("aria-label", "Your groups");
  sheet.innerHTML = `<div class="grabber" aria-hidden="true"></div><h2>Your groups</h2><div class="list">${state.groups.map((g) => `<button class="row" data-group="${g.id}" style="min-height:54px"><img src="logo.jpg" alt="" style="width:32px;height:32px;border-radius:8px;outline:1px solid var(--image-outline);outline-offset:-1px"><span class="row-main"><span class="sym" style="font-weight:500">${esc(groupName(g.title))}</span></span>${g.id === state.groupId ? `<span class="check">${ICON.check}</span>` : ""}</button>`).join("")}</div>`;
  document.body.append(scrim, sheet);
  requestAnimationFrame(() => { scrim.classList.add("on"); sheet.classList.add("on"); });
  if (tg?.initData) tg?.BackButton?.show();
  scrim.addEventListener("click", closeSheet);
  sheet.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-group]"); if (!b) return;
    const id = Number(b.dataset.group);
    closeSheet();
    if (id === state.groupId) return;
    haptic.pick();
    const prev = state.groupId;
    state.groupId = id; state.view = "today"; state.filter = "all"; scrollTo(0, 0);
    $("#nav-left").innerHTML = navLeft();
    $("#view").innerHTML = skeleton();
    try { await loadGroup(id); state.open = {}; state.paidChecked = false; render(); refreshLive(); checkPaid(); } catch { state.groupId = prev; render(); note("Couldn't load that group"); }
  });
}
function closeSheet() {
  const scrim = $(".scrim"), sheet = $(".sheet");
  scrim?.classList.remove("on"); sheet?.classList.remove("on");
  setTimeout(() => { scrim?.remove(); sheet?.remove(); }, 320);
  if (state.view !== "coin") tg?.BackButton?.hide();
}
/** Placeholder rows while a group loads: the page's own shape, never a blank screen. */
function skeleton() {
  const row = `<div class="row static"><span class="skel" style="width:40px;height:40px;border-radius:50%;flex:none"></span><span class="row-main"><span class="skel" style="width:42%;height:15px"></span><span class="skel" style="width:64%;height:11px;margin-top:8px"></span></span><span class="skel" style="width:56px;height:22px;flex:none"></span><span class="skel" style="width:52px;height:15px;flex:none"></span></div>`;
  return `<div class="head"><span class="skel" style="width:120px;height:34px"></span><span class="skel" style="width:62%;height:13px;margin-top:12px"></span><span class="skel" style="width:100%;height:6px;margin-top:22px"></span></div><div class="list" style="margin-top:56px">${row.repeat(7)}</div>`;
}

// ── Launch, onboarding, problems ──────────────────────────────────────────
function showSplash() {
  const el = document.createElement("div");
  el.className = "splash";
  el.innerHTML = `<img src="logo.jpg" alt=""><div class="word">Trackback</div><div class="status" role="status"><div class="loader" aria-hidden="true"><i></i></div>Loading the group's coins</div>`;
  document.body.append(el);
  return el;
}
function hideSplash(el) { el.classList.add("out"); setTimeout(() => el.remove(), 400); }
async function onboarded() {
  if (store.get("onboarded", false)) return true;
  if (!tg?.CloudStorage?.getItem || !tg?.initData) return false;
  return new Promise((r) => { try { tg.CloudStorage.getItem("onboarded", (err, v) => r(!err && v === "1")); } catch { r(false); } setTimeout(() => r(false), 800); });
}
function markOnboarded() { store.set("onboarded", true); try { if (tg?.initData) tg?.CloudStorage?.setItem?.("onboarded", "1"); } catch {} }
function showOnboarding() {
  const d = state.data, title = esc(groupName(d.group.title));
  const sample = (d.calls ?? []).slice(0, 3).map((k) => ({ k, c: state.byId.get(k.id) })).filter((x) => x.c);
  const visual1 = sample.length ? `<div class="list">${sample.map(({ k, c }) => `<div class="row static">${logoHtml(c)}<span class="row-main"><span class="sym">$${esc(c.symbol)}</span><span class="meta">${esc(cap1(shortLabel(k.label)))}, ${esc(ago(k.t))}</span></span></div>`).join("")}</div>` : `<p class="none" style="text-align:center">Calls appear here as Trackback makes them.</p>`;
  const sections = liveSections();
  const secCounts = d.sectionsInfo.map((s) => ({ s, n: (sections[s.id] ?? []).length })).filter((x) => x.n).slice(0, 4);
  const visual2 = secCounts.length ? `<div class="chips" style="flex-wrap:wrap;justify-content:center;overflow:visible">${secCounts.map(({ s, n }, i) => `<span class="chip" aria-pressed="${i === 0}">${esc(CHIP[s.id] ?? s.title)}<span>${n}</span></span>`).join("")}</div>` : `<p class="none" style="text-align:center">Today's coins, sorted.</p>`;
  const r = RECORD[0];
  const visual3 = `<div class="rec" style="box-shadow:none"><div class="rec-head"><h2>${esc(r.title)}</h2><span class="up">${esc(r.verdict)}</span></div>${r.rows.map(meterHtml).join("")}</div>`;
  const pages = [
    ["Never miss a move", `Trackback watches every coin ${title} scans for 30 days, and tells the group when something happens.`, visual1],
    ["Today, sorted", "Every coin scanned today, in the places it belongs: holding with volume, DEX paid, back at the lows, gem calls.", visual2],
    ["Every call, scored", "Wins and losses, compared with coins like it, and checked again every week.", visual3],
  ];
  const el = document.createElement("div");
  el.className = "onboard"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Welcome to Trackback");
  el.innerHTML = `<div class="onboard-top"><button class="text-btn" id="ob-skip">Skip</button></div><div class="pager" id="ob-pager"><div class="pages" id="ob-pages">${pages.map(([h, p, v], i) => `<section class="page${i === 0 ? " on" : ""}" aria-label="${i + 1} of 3"><div class="page-visual vis">${v}</div><h1>${h}</h1><p>${p}</p></section>`).join("")}</div></div><div class="dots" id="ob-dots">${pages.map((_, i) => `<button data-dot="${i}" aria-label="Page ${i + 1} of 3" aria-current="${i === 0 ? "step" : "false"}"><i></i></button>`).join("")}</div><div class="onboard-foot"><button class="btn btn-primary press" id="ob-next">Continue</button></div>`;
  document.body.append(el);
  for (const id of Object.keys(state.logos)) paintLogo(id);
  let i = 0, startX = 0, dx = 0, dragging = false;
  const pagesEl = $("#ob-pages", el), W = () => $("#ob-pager", el).clientWidth;
  const show = (n) => {
    i = Math.max(0, Math.min(2, n));
    pagesEl.classList.remove("drag");
    pagesEl.style.translate = `${-i * W()}px 0`;
    $$(".page", el).forEach((p, k) => p.classList.toggle("on", k === i));
    $$("[data-dot]", el).forEach((b, k) => b.setAttribute("aria-current", k === i ? "step" : "false"));
    $("#ob-next", el).textContent = i === 2 ? `Open ${groupName(d.group.title)}` : "Continue";
  };
  const done = () => { markOnboarded(); haptic.ok(); el.style.transition = "opacity 300ms var(--ease)"; el.style.opacity = "0"; setTimeout(() => el.remove(), 320); };
  el.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.id === "ob-skip") return done();
    if (b.id === "ob-next") { if (i === 2) return done(); haptic.pick(); return show(i + 1); }
    if (b.dataset.dot != null) { haptic.pick(); show(Number(b.dataset.dot)); }
  });
  const pager = $("#ob-pager", el);
  pager.addEventListener("pointerdown", (e) => { dragging = true; startX = e.clientX; dx = 0; pagesEl.classList.add("drag"); pager.setPointerCapture?.(e.pointerId); });
  pager.addEventListener("pointermove", (e) => { if (!dragging) return; dx = e.clientX - startX; if ((i === 0 && dx > 0) || (i === 2 && dx < 0)) dx *= 0.32; pagesEl.style.translate = `${-i * W() + dx}px 0`; });
  const end = () => { if (!dragging) return; dragging = false; const n = dx < -60 ? i + 1 : dx > 60 ? i - 1 : i; if (n !== i) haptic.pick(); show(n); };
  pager.addEventListener("pointerup", end); pager.addEventListener("pointercancel", end);
  addEventListener("resize", () => show(i), { passive: true });
}
function showProblem(status) {
  const copy = {
    tg: ["Open Trackback from Telegram", "This app opens from the Open Trackback button in your chat with @Track_backbot."],
    api: ["Trackback isn't reachable", "The link is missing its server. Close the app and open it again from the bot."],
    none: ["No groups yet", "You're not in a group Trackback watches. Add @Track_backbot to your group, or ask its admin to."],
    401: ["Telegram couldn't confirm it's you", "Close the app and open it again from the bot."],
    403: ["Not in that group", "Trackback only shows a group's coins to its members."],
  }[status] ?? ["Couldn't reach Trackback", "Check your connection, then try again."];
  $("#view").innerHTML = `<div class="empty" style="padding-top:120px"><h2>${esc(copy[0])}</h2><p>${esc(copy[1])}</p>${["tg", "none"].includes(status) ? "" : `<button class="btn btn-plain press" id="retry" style="margin:22px auto 0;min-height:44px;font-size:15px;border-radius:22px">Try again</button>`}</div>`;
  $("#tabs").classList.add("hidden");
  $("#search-btn").style.visibility = "hidden";
  $("#retry")?.addEventListener("click", () => location.reload());
}

boot();
