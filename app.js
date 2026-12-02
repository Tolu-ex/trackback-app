// Trackback Mini App. Live data from the bot's app server (?api=…, behind Telegram's sign-in); prices for what's on
// screen from DexScreener in the phone. Sample mode (?fixture=<name>) plays a synthetic scenario instead and reaches
// nothing live. Logic that can be tested without a page lives in lib.js.
import * as L from "./lib.js?v=8";

const { H, esc, money, moneyShort, priceText, moveText, pct, ago, ageShort, clockText, cap1, groupName, chainName, shortContract, shortLabel } = L;
const tg = window.Telegram?.WebApp ?? null;
const inTg = Boolean(tg?.initData);
const qs = new URLSearchParams(location.search);
const API = (qs.get("api") || "").replace(/\/+$/, "");
const SAMPLE = qs.get("fixture");
const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
let clock = L.makeClock();
let mock = null;
const now = () => clock.now();

// ── Telegram, only as far as this client supports ─────────────────────────
const can = (v) => { try { return Boolean(tg?.isVersionAtLeast?.(v)); } catch { return false; } };
const safely = (fn) => { try { return fn(); } catch { return undefined; } };
let lastPick = 0;
const haptic = {
  tap: () => can("6.1") && safely(() => tg.HapticFeedback.impactOccurred("light")),
  pick: () => { const t = performance.now(); if (t - lastPick < 45) return; lastPick = t; if (can("6.1")) safely(() => tg.HapticFeedback.selectionChanged()); },
  ok: () => can("6.1") && safely(() => tg.HapticFeedback.notificationOccurred("success")),
  warn: () => can("6.1") && safely(() => tg.HapticFeedback.notificationOccurred("warning")),
};
const KEY = SAMPLE ? "tb-sample:" : "tb:";
const store = {
  get(k, d) { try { const v = localStorage.getItem(KEY + k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(KEY + k, JSON.stringify(v)); } catch {} },
};

// ── State ─────────────────────────────────────────────────────────────────
const state = {
  groups: [], groupId: null, data: null, byId: new Map(), kept: new Map(),
  tab: "today", coinId: null, from: null, scroll: {}, focusCall: null,
  filter: "all", kind: "all", sort: store.get("sort", "recent"), coinsShown: 40, todayAll: false,
  order: {}, pending: {},
  expanded: new Set(), tf: "scan", ct: store.get("chart", "line"),
  live: {}, liveOk: true, liveLastOk: 0, liveEver: false, liveDelay: 20_000,
  logos: SAMPLE ? {} : store.get("logos", {}), paid: SAMPLE ? {} : store.get("paid", {}),
  q: "", recent: store.get("recent", []),
  scrubbing: false, switching: false, booted: false, modals: [],
};
const loader = L.createGroupLoader((id, signal) => api(`/api/group?id=${encodeURIComponent(id)}`, signal));

async function api(path, signal) {
  if (mock) return mock.api(path, signal);
  const r = await fetch(`${API}${path}`, { headers: { "x-telegram-init-data": tg?.initData ?? "" }, cache: "no-store", signal });
  if (!r.ok) throw Object.assign(new Error(`api ${r.status}`), { status: r.status });
  return r.json();
}

// ── Coins: prices, market caps, moves ─────────────────────────────────────
const coinOf = (id) => state.byId.get(id) ?? state.kept.get(id) ?? null;
const basisOf = (c) => L.capBasis(c);
const quoteOf = (c) => L.quoteOf(c, state.live[c.id]);
const priceOf = (c) => quoteOf(c)?.price ?? 0;
const capOf = (c) => priceOf(c) * basisOf(c).scale;
const scanCapOf = (c) => (c.scanPrice > 0 ? c.scanPrice * basisOf(c).scale : c.scanMcap);
const sinceOf = (c) => (c.scanPrice > 0 && priceOf(c) > 0 ? priceOf(c) / c.scanPrice : NaN);
const capText = (c, v) => (basisOf(c).kind === "price" ? priceText(v) : money(v));
const capShort = (c, v) => (basisOf(c).kind === "price" ? priceText(v) : moneyShort(v));
const change24Of = (c) => { const l = state.live[c.id]; return Number.isFinite(l?.change24) ? l.change24 : Number.isFinite(c.change24) ? c.change24 : NaN; };
const freshOf = (c) => L.freshness(quoteOf(c), now(), { refreshOk: state.liveOk });
const callsOf = (id) => (state.data?.calls ?? []).filter((k) => k.id === id);
const toneOf = (x) => (x >= 1 ? "up" : x > 0 ? "down" : "flat");
const name = () => groupName(state.data?.group?.title ?? state.groups.find((g) => String(g.id) === String(state.groupId))?.title ?? "");

/** The app-wide line about prices: live, or how old the newest price is and why. */
function appFreshness() {
  if (state.liveOk && state.liveEver && now() - state.liveLastOk < 90_000) return { state: "live", text: "Live prices" };
  if (!state.liveOk && state.liveEver) return { state: "stale", text: `Couldn't refresh prices. Last ${clockText(state.liveLastOk, now())}` };
  if (!state.liveOk) return { state: "stale", text: `Couldn't reach live prices. Showing the bot's, ${ago(state.data?.asOf, now())}` };
  return { state: "recent", text: `Prices from the bot, ${ago(state.data?.asOf, now())}` };
}

// ── Pieces ────────────────────────────────────────────────────────────────
const ICON = {
  chevron: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>',
  search: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.6-3.6"/></svg>',
  back: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m15 18-6-6 6-6"/></svg>',
  today: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="16" rx="3"/><path d="M3.5 9.5h17M8.5 2.5v4M15.5 2.5v4"/></svg>',
  coins: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><ellipse cx="12" cy="6" rx="7" ry="2.6"/><path d="M5 6v4c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6V6M5 10v4c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-4M5 14v4c0 1.4 3.1 2.6 7 2.6s7-1.2 7-2.6v-4" fill="none"/></svg>',
  alerts: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M6 9a6 6 0 0 1 12 0c0 6 2.5 8 2.5 8h-17S6 15 6 9"/><path d="M10.3 20a1.9 1.9 0 0 0 3.4 0"/></svg>',
  record: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 20V11M12 20V5M19 20v-6"/></svg>',
  copy: '<svg class="i-a" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8.5" y="8.5" width="12" height="12" rx="2.5"/><path d="M15.5 8.5V6a2.5 2.5 0 0 0-2.5-2.5H6A2.5 2.5 0 0 0 3.5 6v7A2.5 2.5 0 0 0 6 15.5h2.5"/></svg>',
  done: '<svg class="i-b" width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  check: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 6 9 17l-5-5"/></svg>',
  clock: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
  clear: '<svg width="17" height="17" viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="10" fill="currentColor"/><path d="m15 9-6 6M9 9l6 6" stroke="var(--ground)" stroke-width="2.2" stroke-linecap="round"/></svg>',
  out: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5"/></svg>',
  line: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 17l5-6 4 3.5 5-7 4 4"/></svg>',
  candles: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M8 3v4M8 17v4M16 5v5M16 18v2"/><rect x="5.5" y="7" width="5" height="10" rx="1.2"/><rect x="13.5" y="10" width="5" height="8" rx="1.2"/></svg>',
  open: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
};
/** The one mark for what a check established; the same six everywhere. */
const MARK = {
  found: '<span class="mark m-found" aria-hidden="true"></span>', clear: '<span class="mark m-clear" aria-hidden="true"></span>',
  flag: '<span class="mark m-flag" aria-hidden="true">!</span>', none: '<span class="mark m-none" aria-hidden="true"></span>',
  unchecked: '<span class="mark m-unchecked" aria-hidden="true"></span>', failed: '<span class="mark m-failed" aria-hidden="true">?</span>',
};
const STATE_WORD = { found: "Found", clear: "Nothing flagged", flag: "Flagged", none: "Checked, none", unchecked: "Not checked", failed: "Check failed" };

const logoUrl = (id) => (mock ? mock.logos[id] : state.logos[id]) ?? null;
function logoHtml(c, cls = "logo") {
  const url = logoUrl(c.id);
  return `<span class="${cls}" data-logo="${esc(c.id)}" aria-hidden="true"><span class="ini">${esc(String(c.symbol ?? "?").slice(0, 2))}</span>${url ? `<img alt="" src="${esc(url)}" decoding="async" onload="this.classList.add('on')" onerror="this.remove()">` : ""}</span>`;
}
function paintLogo(id) {
  const url = logoUrl(id); if (!url) return;
  for (const el of $$(`[data-logo="${CSS.escape(id)}"]`)) {
    if (el.querySelector("img")) continue;
    const img = new Image();
    img.alt = ""; img.decoding = "async"; img.onload = () => img.classList.add("on"); img.onerror = () => img.remove();
    img.src = url; el.append(img);
  }
}
const PHOTO_OK = /^data:image\/(png|jpeg|webp|gif|svg\+xml);base64,[a-z0-9+/=]+$/i;
const photoOf = (g) => (g?.photo && PHOTO_OK.test(g.photo) ? g.photo : "logo.jpg");
const titleOf = (g) => (g?.title ? groupName(g.title) : "Untitled group");

// ── The scan line ─────────────────────────────────────────────────────────
let uid = 0;
/** Grey before the moment, then green above that moment's price and red below it. Stretches with no prices are
 *  dotted. Returns the geometry so the coin chart can add to it. */
function scanLine(pts, { from, at, base, w, h, padX = 2, padY = 3, stroke = 1.5, wash = 0.16 }) {
  let vis = pts.filter((p) => p[0] >= from);
  const before = pts.filter((p) => p[0] < from).at(-1);
  if (before && vis.length) vis = [[from, before[1] + ((vis[0][1] - before[1]) * (from - before[0])) / (vis[0][0] - before[0] || 1)], ...vis];
  if (vis.length < 2 || !(base > 0)) return null;
  const t0 = vis[0][0], t1 = vis.at(-1)[0];
  let lo = Math.min(base, ...vis.map((p) => p[1])), hi = Math.max(base, ...vis.map((p) => p[1]));
  if (hi - lo < hi * 0.004) { hi *= 1.01; lo *= 0.99; }
  const x = (t) => padX + ((t - t0) / (t1 - t0 || 1)) * (w - 2 * padX);
  const y = (v) => padY + ((hi - v) / (hi - lo)) * (h - 2 * padY);
  const xy = (p) => `${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`;
  const split = (list) => {
    let solid = "", gap = "";
    list.forEach((p, i) => {
      if (!i) { solid += `M${xy(p)}`; return; }
      if (p[0] - list[i - 1][0] > 3 * H) { gap += `M${xy(list[i - 1])}L${xy(p)}`; solid += `M${xy(p)}`; } else solid += `L${xy(p)}`;
    });
    return { solid, gap };
  };
  const pre = vis.filter((p) => p[0] <= at), post = vis.filter((p) => p[0] >= at);
  const yb = y(base), n = ++uid;
  let svg = `<path d="M${padX} ${yb.toFixed(1)}H${w - padX}" class="sl-base"/>`;
  if (pre.length >= 2) { const sp = split(pre); svg += `<path d="${sp.solid}" class="sl-pre" stroke-width="${stroke}"/>${sp.gap ? `<path d="${sp.gap}" class="sl-pre sl-gap" stroke-width="${stroke}"/>` : ""}`; }
  if (post.length >= 2) {
    const sp = split(post), full = post.map((p, i) => `${i ? "L" : "M"}${xy(p)}`).join("");
    const area = `${full}L${x(post.at(-1)[0]).toFixed(1)} ${yb.toFixed(1)}L${x(post[0][0]).toFixed(1)} ${yb.toFixed(1)}Z`;
    svg += `<defs><clipPath id="ab${n}"><rect x="0" y="-20" width="${w}" height="${(yb + 20).toFixed(1)}"/></clipPath><clipPath id="be${n}"><rect x="0" y="${yb.toFixed(1)}" width="${w}" height="${(h - yb + 20).toFixed(1)}"/></clipPath>`
      + `<linearGradient id="ga${n}" gradientUnits="userSpaceOnUse" x1="0" y1="${padY}" x2="0" y2="${yb.toFixed(1)}"><stop offset="0" stop-color="var(--line-up)" stop-opacity="${wash}"/><stop offset="1" stop-color="var(--line-up)" stop-opacity="0"/></linearGradient>`
      + `<linearGradient id="gb${n}" gradientUnits="userSpaceOnUse" x1="0" y1="${yb.toFixed(1)}" x2="0" y2="${h - padY}"><stop offset="0" stop-color="var(--line-down)" stop-opacity="0"/><stop offset="1" stop-color="var(--line-down)" stop-opacity="${wash}"/></linearGradient></defs>`
      + `<path d="${area}" fill="url(#ga${n})" clip-path="url(#ab${n})"/><path d="${area}" fill="url(#gb${n})" clip-path="url(#be${n})"/>`
      + [[sp.solid, ""], [sp.gap, " sl-gap"]].filter(([d]) => d).map(([d, k]) => `<path d="${d}" class="sl-up${k}" stroke-width="${stroke}" clip-path="url(#ab${n})"/><path d="${d}" class="sl-dn${k}" stroke-width="${stroke}" clip-path="url(#be${n})"/>`).join("");
  }
  const end = vis.at(-1);
  return { svg, x, y, yb, vis, post, t0, t1, end, up: end[1] >= base };
}
const seriesFor = (c, anchor) => L.seriesOf({ candles: state.data?.candles?.[c.id] ?? [], scale: basisOf(c).scale, asOf: state.data?.asOf, anchor, quote: quoteOf(c) });
/** A row's scan line, 56 by 26: a short run-up, the moment, everything since. */
function sparkSvg(c, at, price) {
  const lead = Math.max(3 * H, 0.3 * (now() - at));
  const g = scanLine(seriesFor(c, [at, price]), { from: at - lead, at, base: price * basisOf(c).scale, w: 56, h: 26, padX: 2.5, padY: 3 });
  if (!g) return "";
  return `<svg class="spark" viewBox="0 0 56 26" width="56" height="26" aria-hidden="true">${g.svg}<circle cx="${g.x(g.end[0]).toFixed(1)}" cy="${g.y(g.end[1]).toFixed(1)}" r="2" class="${g.up ? "fill-up" : "fill-dn"}"/></svg>`;
}

// ── Rows ──────────────────────────────────────────────────────────────────
/** One coin: logo; ticker over one fact; its scan line; its move since the scan over how long ago that was. */
function coinRow(c, metaHtml, { attrs = null, when = null, spark = true } = {}) {
  const x = sinceOf(c);
  return `<button class="row" ${attrs ?? `data-open="${esc(c.id)}"`} data-id="${esc(c.id)}"><span class="lg">${logoHtml(c)}</span><span class="row-main"><span class="sym">$${esc(c.symbol)}</span><span class="meta">${metaHtml}</span></span>${spark ? `<span class="spark-slot" data-spark="${esc(c.id)}" data-at="${c.scannedAt}" data-base="${c.scanPrice}">${sparkSvg(c, c.scannedAt, c.scanPrice)}</span>` : ""}<span class="end"><span class="move ${toneOf(x)}" data-since="${esc(c.id)}">${moveText(x)}</span><span class="when">${esc(when ?? `${ageShort(c.scannedAt, now())} ago`)}</span></span></button>`;
}
const capMeta = (c) => `<span data-mc="${esc(c.id)}">${esc(capShort(c, capOf(c)))}</span>${basisOf(c).kind === "price" ? " price" : ""}`;
const CHIP = { holding: "Holding", paid: "DEX paid", fomo: "FOMO holders", dev: "Dev found", lows: "Lows", smart: "Smart money", gems: "Gems" };
const RULE = {
  holding: "Over $250K traded in 24 hours, within 25% of its high since the scan, and above its scan price.",
  paid: "A paid DexScreener profile. A team spending money, not a sign it's safe.",
  fomo: "FOMO traders holding $50 or more, most first. Only checked where the smart-money rules looked.",
  dev: "A dev lead Trackback found. A lead to look into, not a safety check.",
  lows: "At the bottom of a range it has held, or a zigzag floor it has bounced off, in the last 24 hours.",
  smart: "Wallets and FOMO traders with a winning record bought, in the last 24 hours.",
  gems: "Passed Trackback's gem checks in the last 24 hours.",
};
const EMPTY = {
  holding: "None of today's coins is near its high with that much trading.", paid: "None of today's coins has a paid profile.",
  fomo: "None of today's coins has FOMO traders holding, where checked.", dev: "No dev leads for today's coins yet.",
  lows: "No coin back at its lows in the last 24 hours.", smart: "No smart-money buying in the last 24 hours.", gems: "No gem calls in the last 24 hours.",
};
function sectionFact(sec, c) {
  if (sec === "all") return capMeta(c);
  if (sec === "holding") return esc(`${Math.min(100, Math.round((priceOf(c) / Math.max(c.peakPrice ?? 0, priceOf(c))) * 100))}% of its high, ${moneyShort(c.vol24)} traded`);
  if (sec === "paid") { const p = L.paidCheck(c, state.paid[c.id], now()); return esc(p.detail); }
  if (sec === "fomo") return esc(`${c.fomo?.holders ?? 0} FOMO trader${c.fomo?.holders === 1 ? "" : "s"} holding`);
  if (sec === "dev") return esc(c.dev ? `Dev lead @${c.dev.handle}` : "Dev lead");
  const k = (state.data.calls ?? []).find((x) => x.id === c.id && x.section === sec);
  return esc(k ? `${shortLabel(k.label)}, ${ageShort(k.t, now())} ago` : chainName(c.chain));
}

// ── Lists that hold still ─────────────────────────────────────────────────
/** The rows a list shows: the order it had when the person arrived, until they ask for the update. */
function listOrder(key, freshIds) {
  const shown = state.order[key];
  if (!shown) { state.order[key] = freshIds.slice(); state.pending[key] = null; return state.order[key]; }
  const r = L.holdOrder(shown, freshIds);
  state.pending[key] = r.added.length || r.removed.length ? r : null;
  return shown.filter((id) => coinOf(id));
}
function pendingPill(key) {
  const p = state.pending[key];
  if (!p) return `<div class="pending" data-pending-slot="${esc(key)}"></div>`;
  const bits = [p.added.length ? `${p.added.length} new` : "", p.removed.length ? `${p.removed.length} left this list` : ""].filter(Boolean).join(", ");
  return `<div class="pending" data-pending-slot="${esc(key)}"><button class="pill press" data-apply="${esc(key)}">${esc(cap1(bits))}. Update the list</button></div>`;
}
function applyPending(key) { delete state.order[key]; state.pending[key] = null; haptic.pick(); render({ quiet: true }); }

// ── Today ─────────────────────────────────────────────────────────────────
function liveSections() {
  const d = state.data, today = d.today.map(coinOf).filter(Boolean);
  const peak = (c) => Math.max(c.peakPrice ?? 0, priceOf(c));
  return {
    ...d.sections,
    holding: today.filter((c) => c.vol24 >= 250_000 && peak(c) > 0 && priceOf(c) >= 0.75 * peak(c) && priceOf(c) >= c.scanPrice).sort((a, b) => b.vol24 - a.vol24).map((c) => c.id),
    paid: today.filter((c) => L.paidCheck(c, state.paid[c.id], now()).state === "found").map((c) => c.id),
  };
}
function todayIds(f, sections) {
  const today = state.data.today.map(coinOf).filter(Boolean);
  if (f === "all") return [...today].sort((a, b) => (sinceOf(b) || 0) - (sinceOf(a) || 0)).map((c) => c.id);
  return (sections[f] ?? []).filter((id) => coinOf(id));
}
function viewToday() {
  const d = state.data, today = d.today.map(coinOf).filter(Boolean), sections = liveSections(), all = d.coins.length;
  const fresh = appFreshness();
  const head = `<header class="head"><h1>Today</h1><p class="sub"><span data-today-count>${today.length} scanned in the last 24 hours</span></p><p class="fresh f-${fresh.state}" data-fresh-app><i aria-hidden="true"></i><span>${esc(fresh.text)}</span></p></header>`;
  if (!today.length) {
    return `${head}<section class="empty-state"><p class="brand-line">The chat moves on. Trackback keeps watching.</p><p>Nothing scanned in ${esc(name())} in the last 24 hours. Paste a contract in the group and Trackback starts watching it.</p>${all ? `<button class="btn btn-quiet press" data-tab="coins">Browse ${all} older scan${all === 1 ? "" : "s"}</button>` : ""}</section>`;
  }
  const priced = today.filter((c) => sinceOf(c) > 0), up = priced.filter((c) => sinceOf(c) >= 1).length, down = priced.length - up;
  const day = priced.length >= 2 ? `<div class="day" role="img" aria-label="${up} of today's coins above their scan price, ${down} below"><div class="day-bar">${up ? `<i class="g" style="flex:${up}"></i>` : ""}${down ? `<i class="r" style="flex:${down}"></i>` : ""}</div><div class="day-legend"><span><b class="up">${up} above</b> their scan price</span><span><b class="down">${down} below</b></span></div></div>` : "";
  const look = L.attention({ coins: d.coins, todayIds: d.today, calls: d.calls ?? [], now: now(), priceOf });
  const lookIds = listOrder("look", look.map((a) => a.id));
  const why = new Map(look.map((a) => [a.id, a]));
  const lookHtml = lookIds.length ? `<section class="block" aria-labelledby="h-look"><h2 class="block-title" id="h-look">Worth a look</h2>${pendingPill("look")}<div class="list">${lookIds.map((id) => { const c = coinOf(id), a = why.get(id); return c ? coinRow(c, `<span class="why why-${esc(a?.kind ?? "")}">${esc(a?.reason ?? "")}</span>`, { when: a?.kind === "rediscovered" ? "Found again" : null, spark: false }) : ""; }).join("")}</div></section>` : "";
  const counts = Object.fromEntries(d.sectionsInfo.map((s) => [s.id, (sections[s.id] ?? []).length]));
  const order = ["all", ...d.sectionsInfo.map((s) => s.id).sort((a, b) => Number(!counts[a]) - Number(!counts[b]))];
  const f = order.includes(state.filter) ? state.filter : "all";
  const chips = order.map((id) => { const n = id === "all" ? today.length : counts[id]; return `<button class="chip" data-filter="${id}" aria-pressed="${id === f}" data-empty="${!n}">${id === "all" ? "All" : esc(CHIP[id] ?? id)}<span>${n}</span></button>`; }).join("");
  const key = `today:${f}`, ids = listOrder(key, todayIds(f, sections)), SHOW = 15;
  const rows = (state.todayAll ? ids : ids.slice(0, SHOW)).map((id) => coinRow(coinOf(id), sectionFact(f, coinOf(id)))).join("");
  const more = ids.length > SHOW ? `<button class="more press" data-more-today aria-expanded="${state.todayAll}">${state.todayAll ? "Show fewer" : `Show all ${ids.length}`}</button>` : "";
  const none = ids.length ? "" : `<p class="none">${esc(EMPTY[f] ?? "")}</p>`;
  const older = all > today.length ? `<button class="browse press" data-tab="coins"><span><b>Older scans</b><span>${all - today.length} more coin${all - today.length === 1 ? "" : "s"} Trackback is still watching</span></span>${ICON.open}</button>` : "";
  return `${head}${day}${lookHtml}<section class="block" aria-labelledby="h-today"><h2 class="block-title" id="h-today">Scanned today</h2><div class="chips" role="group" aria-label="Show">${chips}</div>${f === "all" ? "" : `<p class="rule">${esc(RULE[f] ?? "")}</p>`}${pendingPill(key)}<div class="list">${rows}</div>${more}${none}</section>${older}`;
}

// ── Coins: everything the group scanned ───────────────────────────────────
const SORTS = [["recent", "Newest"], ["move", "Since scan"], ["cap", "Market cap"]];
function coinsIds() {
  const list = state.data.coins.slice();
  if (state.sort === "move") list.sort((a, b) => (sinceOf(b) || 0) - (sinceOf(a) || 0));
  else if (state.sort === "cap") list.sort((a, b) => (basisOf(b).kind === "price" ? 0 : capOf(b)) - (basisOf(a).kind === "price" ? 0 : capOf(a)));
  else list.sort((a, b) => b.scannedAt - a.scannedAt);
  return list.map((c) => c.id);
}
function bucketOf(c) {
  const h = (now() - c.scannedAt) / H;
  return h < 24 ? "Today" : h < 48 ? "Yesterday" : h < 7 * 24 ? "This week" : "Earlier";
}
function viewCoins() {
  const d = state.data, n = d.coins.length;
  const head = `<header class="head"><h1>Coins</h1><p class="sub">${n ? `${n} coin${n === 1 ? "" : "s"}, last 30 days` : `Nothing scanned in ${esc(name())} yet`}</p></header>`;
  if (!n) return `${head}<section class="empty-state"><p class="brand-line">You've already scanned the gem you're looking for.</p><p>Once the group scans coins, every one of them is listed here for 30 days.</p></section>`;
  const seg = `<div class="seg" role="group" aria-label="Sort">${SORTS.map(([k, l]) => `<button data-sort="${k}" aria-pressed="${state.sort === k}">${l}</button>`).join("")}</div>`;
  const key = `coins:${state.sort}`, ids = listOrder(key, coinsIds()), shown = ids.slice(0, state.coinsShown);
  let html = "", bucket;
  for (const id of shown) {
    const c = coinOf(id);
    const b = state.sort === "recent" ? bucketOf(c) : null;
    if (b !== bucket) { html += `${bucket === undefined ? "" : "</div>"}${b ? `<h3 class="list-head">${b}</h3>` : ""}<div class="list">`; bucket = b; }
    html += coinRow(c, capMeta(c));
  }
  if (bucket !== undefined) html += "</div>";
  const more = ids.length > shown.length ? `<button class="more press" data-more-coins>Show ${Math.min(40, ids.length - shown.length)} more of ${ids.length - shown.length}</button>` : "";
  return `${head}<div class="toolbar">${seg}</div>${pendingPill(key)}${html}${more}`;
}

// ── Alerts ────────────────────────────────────────────────────────────────
const KINDS = [["all", "All"], ["lows", "Lows"], ["smart", "Smart money"], ["gems", "Gems"], ["other", "Other"]];
function alertCard(k) {
  const c = coinOf(k.id); if (!c) return "";
  const m = L.alertMoves(k, c, priceOf(c), change24Of(c)), again = L.rediscovered(c, k);
  const stat = (label, value, cls, attrs = "") => `<span class="st"><span class="st-k">${label}</span><span class="st-v ${cls}" ${attrs}>${value}</span></span>`;
  return `<button class="row alert" data-open="${esc(c.id)}" data-call="${k.t}" data-id="${esc(c.id)}">
    <span class="a-top"><span class="lg">${logoHtml(c)}</span><span class="row-main"><span class="sym">$${esc(c.symbol)}${again ? `<span class="tag">Found again</span>` : ""}</span><span class="meta">${esc(shortLabel(k.label))}</span></span><span class="spark-slot" data-spark="${esc(c.id)}" data-at="${k.t}" data-base="${k.price}">${sparkSvg(c, k.t, k.price)}</span></span>
    <span class="a-why">${esc(L.WHY[k.kind] ?? cap1(k.label))} ${esc(clockText(k.t, now()))}, at ${esc(k.mcap > 0 ? moneyShort(k.mcap) : priceText(k.price))}.</span>
    <span class="a-stats">${stat("Since alert", moveText(m.sinceAlert), toneOf(m.sinceAlert), `data-after="${esc(c.id)}" data-from="${k.price}"`)}${stat("Since scan", moveText(m.sinceScan), toneOf(m.sinceScan), `data-since="${esc(c.id)}"`)}${stat("Last 24h", pct(m.change24 / 100), m.change24 >= 0 ? "up" : "down", `data-ch24="${esc(c.id)}"`)}</span>
  </button>`;
}
function viewAlerts() {
  const calls = state.data.calls ?? [];
  const keep = (k) => state.kind === "all" || (state.kind === "other" ? !k.section : k.section === state.kind);
  const list = calls.filter(keep);
  const chips = KINDS.map(([id, label]) => { const n = id === "all" ? calls.length : calls.filter((k) => (id === "other" ? !k.section : k.section === id)).length; return `<button class="chip" data-kind="${id}" aria-pressed="${state.kind === id}" data-empty="${!n}">${label}<span>${n}</span></button>`; }).join("");
  const todayKey = new Date(now()).toDateString(), yKey = new Date(now() - 24 * H).toDateString();
  const groups = [];
  for (const k of list) {
    const key = new Date(k.t).toDateString(), label = key === todayKey ? "Today" : key === yKey ? "Yesterday" : "Earlier";
    if (!groups.length || groups.at(-1).label !== label) groups.push({ label, items: [] });
    groups.at(-1).items.push(k);
  }
  const body = groups.length ? groups.map((g) => `<h3 class="list-head">${g.label}</h3><div class="list">${g.items.map(alertCard).join("")}</div>`).join("") : `<p class="none">${state.kind === "all" ? "No calls on the group's coins in the last 48 hours." : "None of this kind in the last 48 hours."}</p>`;
  return `<header class="head"><h1>Alerts</h1><p class="sub">Trackback's calls on ${esc(name())}'s coins, last 48 hours</p></header><div class="chips" role="group" aria-label="Show">${chips}</div>${body}`;
}

// ── Record ────────────────────────────────────────────────────────────────
function viewRecord() {
  const meter = ([label, ours, base]) => `<div class="meter"><div class="k">${esc(label)}</div><div class="meter-row"><div class="meter-track"><div class="meter-fill ours" style="width:${ours}%"></div></div><span class="meter-val">${ours}%</span></div>${base == null ? "" : `<div class="meter-row"><div class="meter-track"><div class="meter-fill base" style="width:${base}%"></div></div><span class="meter-val fog">${base}%</span></div>`}</div>`;
  const studies = L.RECORD.map((r) => `<article class="study"><div class="study-head"><h2>${esc(r.title)}</h2><span class="verdict v-${r.tone}">${esc(r.verdict)}</span></div>
    <dl class="facts"><div><dt>Period</dt><dd>${esc(r.period)}</dd></div><div><dt>Sample</dt><dd>${esc(r.sample)}</dd></div><div><dt>Compared with</dt><dd>${esc(r.baseline ?? "Nothing; no comparison group")}</dd></div></dl>
    ${r.rows.map(meter).join("")}<p class="limits"><b>Limits.</b> ${esc(r.limits)}</p></article>`).join("");
  return `<header class="head"><h1>Track record</h1><p class="sub">Dated research, ${esc(L.RESEARCH.span)}</p></header><aside class="note-box"><b>Research, not live results.</b> ${esc(L.RESEARCH.note)}</aside><div class="legend" aria-hidden="true"><span><i class="ours"></i>Trackback's call</span><span><i class="base"></i>What it's compared with</span></div>${studies}`;
}

// ── Coin ──────────────────────────────────────────────────────────────────
function checkRow(key, title, chk, extra = "") {
  const open = state.expanded.has(key);
  return `<div class="check" data-check="${esc(key)}"><button class="check-sum" aria-expanded="${open}" aria-controls="cb-${esc(key)}" data-toggle="${esc(key)}">${MARK[chk.state]}<span class="check-k">${esc(title)}</span><span class="check-v s-${chk.state}">${chk.value.startsWith("@") ? esc(chk.value) : esc(chk.value)}</span><span class="chev" aria-hidden="true">${ICON.chevron}</span></button><div class="check-body" id="cb-${esc(key)}" ${open ? "" : "hidden"}><p>${esc(chk.detail)}</p>${chk.caution ? `<p class="caution">${esc(chk.caution)}</p>` : ""}${extra}<p class="state-word">${esc(STATE_WORD[chk.state])}</p></div></div>`;
}
function checksHtml(c) {
  const n = now(), smart = callsOf(c.id).filter((k) => k.section === "smart");
  const dev = L.devCheck(c, n), fomo = L.fomoCheck(c, n), contract = L.contractCheck(c, n), paid = L.paidCheck(c, state.paid[c.id], n), holders = L.holdersCheck(c);
  const liq = c.liq > 0 && capOf(c) > 0 && basisOf(c).kind !== "price" ? c.liq / capOf(c) : null;
  const market = { state: "found", value: money(c.liq), detail: "" };
  const marketRows = [["Liquidity", c.liq > 0 ? `${money(c.liq)}${liq == null ? "" : liq < 0.01 ? ", under 1% of market cap" : `, ${Math.round(liq * 100)}% of market cap`}` : "Not recorded"], ["Traded, last 24h", c.vol24 > 0 ? money(c.vol24) : "Not recorded"], ["Price", priceText(priceOf(c))], ["Launched", c.launchedAt ? cap1(ago(c.launchedAt, n)) : "Not recorded"], ["Chain", chainName(c.chain)], ["Contract", `<span class="mono">${esc(shortContract(c.id))}</span>`]];
  const marketBody = `<dl class="kv">${marketRows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${k === "Contract" ? v : esc(v)}</dd></div>`).join("")}</dl><button class="btn btn-quiet small press" data-copy="${esc(c.id)}">${ICON.copy}<span>Copy contract</span></button>`;
  const smartHtml = smart.length ? `<ul class="mini">${smart.map((k) => `<li>${esc(shortLabel(k.label))}, ${esc(clockText(k.t, n))}</li>`).join("")}</ul>` : "";
  const devLink = c.dev ? `<button class="btn btn-quiet small press" data-x="${esc(c.dev.handle)}">${ICON.out}<span>Open @${esc(c.dev.handle)} on X</span></button>` : "";
  return `<h2 class="section-title">Wallets</h2>${checkRow(`${c.id}:fomo`, "FOMO traders", fomo, smartHtml)}
    <h2 class="section-title">Developer</h2>${checkRow(`${c.id}:dev`, "Dev lead", dev, devLink)}
    <h2 class="section-title">DEX profile</h2>${checkRow(`${c.id}:paid`, "DexScreener", paid)}
    <h2 class="section-title">Risk checks</h2>${checkRow(`${c.id}:contract`, "Contract", contract, contract.flags ? `<ul class="mini flags">${contract.flags.map((f) => `<li>${esc(f)}</li>`).join("")}</ul>` : "")}${checkRow(`${c.id}:holders`, "Top 10 wallets", holders)}
    <h2 class="section-title">Market</h2>${checkRow(`${c.id}:market`, "Liquidity and trading", { ...market, value: c.liq > 0 ? moneyShort(c.liq) : "Not recorded", detail: "" }, marketBody)}`;
}
function sinceBlock(c) {
  const x = sinceOf(c), n = now(), scanCap = scanCapOf(c);
  const peak = L.peakSince({ candles: state.data.candles?.[c.id] ?? [], at: c.scannedAt, scale: basisOf(c).scale, peakPrice: c.peakPrice, quotePrice: priceOf(c) });
  return `<div class="since-main"><span class="since-k">Since ${esc(name())} scanned it</span><span class="since-v ${toneOf(x)}">${moveText(x)}</span></div><div class="since-facts"><span>Scanned ${esc(clockText(c.scannedAt, n))}, at ${esc(capShort(c, scanCap))}</span><span>Highest since ${esc(capShort(c, peak))}${scanCap > 0 ? `, ${peak / scanCap < 1.005 ? "never above the scan" : `${moveText(peak / scanCap)} over the scan`}` : ""}</span></div>`;
}
function eventsHtml(c) {
  const n = now(), scanCap = scanCapOf(c);
  const ev = [{ t: c.scannedAt, title: `Scanned in ${name()}`, why: "", price: c.scanPrice, cap: scanCap, scan: true }, ...callsOf(c.id).map((k) => ({ t: k.t, title: shortLabel(k.label), why: L.WHY[k.kind] ?? "", price: k.price, cap: k.mcap, again: L.rediscovered(c, k) }))].sort((a, b) => a.t - b.t);
  return ev.map((e) => { const x = e.price > 0 ? priceOf(c) / e.price : NaN; return `<li class="ev${e.scan ? " scan" : ""}${state.focusCall === e.t ? " focus" : ""}" data-ev="${e.t}"><i class="ev-dot" aria-hidden="true"></i><div class="ev-main"><div class="ev-title">${esc(e.title)}${e.again ? `<span class="tag">Found again</span>` : ""}</div><div class="ev-meta">${esc(clockText(e.t, n))}, at ${esc(e.cap > 0 ? capShort(c, e.cap) : priceText(e.price))}</div>${e.why ? `<div class="ev-why">${esc(e.why)}</div>` : ""}</div><span class="ev-x"><span class="move ${toneOf(x)}" data-after="${esc(c.id)}" data-from="${e.price}">${moveText(x)}</span><span class="when">since then</span></span></li>`; }).join("");
}
function viewCoin(id) {
  const c = coinOf(id);
  if (!c) return `<div class="empty-state"><h1 class="small-h">Not tracked any more</h1><p>Trackback stopped watching this coin.</p></div>`;
  const b = basisOf(c), fr = freshOf(c), ch = change24Of(c);
  const named = c.name && c.name.replace(/\s*\(sample\)$/, "").toLowerCase() !== String(c.symbol).toLowerCase() ? c.name : "";
  const ranges = [["scan", "Since scan"], ["1d", "24h"], ["3d", "3 days"]].map(([k, l]) => `<button data-tf="${k}" aria-pressed="${state.tf === k}">${l}</button>`).join("");
  return `<header class="coin-head">${logoHtml(c, "logo big")}<div class="coin-name"><h1>$${esc(c.symbol)}</h1><p class="meta">${esc([named, chainName(c.chain)].filter(Boolean).join(", "))}</p></div><button class="contract press" data-copy="${esc(c.id)}" aria-label="Copy contract ${esc(c.id)}"><span class="mono">${esc(shortContract(c.id))}</span><span class="swap">${ICON.copy}${ICON.done}</span></button></header>
  <section class="obs" aria-label="Current ${esc(b.label.toLowerCase())}"><div class="obs-k"><span>${esc(b.label)}</span><span class="fresh-tag f-${fr.state}" data-fresh="${esc(c.id)}"><i aria-hidden="true"></i>${esc(fr.label)}</span></div><div class="obs-v" data-quote="${esc(c.id)}">${esc(capText(c, capOf(c)))}</div><div class="obs-sub" data-quote-sub><span data-ch24-line="${esc(c.id)}">${Number.isFinite(ch) ? `<b class="${ch >= 0 ? "up" : "down"}">${pct(ch / 100)}</b> in the last 24 hours` : "No 24-hour change on record"}</span></div></section>
  <section class="since" data-since-block="${esc(c.id)}">${sinceBlock(c)}</section>
  <section class="chart-sec" aria-label="Chart"><div class="chart" data-chart="${esc(c.id)}" tabindex="0" role="img" aria-roledescription="chart" aria-label="${esc(b.label)} chart. Drag along it, or focus it and use the arrow keys, to read any moment." aria-describedby="chart-foot"></div><p class="sr" aria-live="polite" id="chart-live"></p>
  <div class="chart-bar"><div class="range" role="group" aria-label="Chart range">${ranges}</div><div class="ct" role="group" aria-label="Chart type"><button data-ct="line" aria-pressed="${state.ct !== "candles"}" aria-label="Line">${ICON.line}</button><button data-ct="candles" aria-pressed="${state.ct === "candles"}" aria-label="Candles">${ICON.candles}</button></div></div><p class="chart-foot" id="chart-foot" data-chart-foot></p></section>
  <h2 class="section-title">In ${esc(name())}</h2><ol class="story" data-story="${esc(c.id)}">${eventsHtml(c)}</ol>
  <div data-checks="${esc(c.id)}">${checksHtml(c)}</div>`;
}

// ── The coin chart ────────────────────────────────────────────────────────
const CH = { H: 232, PX: 16, PY: 30 };
const anchorAt = (px, W) => (px < 56 ? ["start", Math.max(px, 4)] : px > W - 56 ? ["end", Math.min(px, W - 4)] : ["middle", px]);
function rangeFrom(c) {
  const n = now();
  return state.tf === "1d" ? n - 24 * H : state.tf === "3d" ? n - 72 * H : c.scannedAt - Math.max(3 * H, 0.3 * (n - c.scannedAt));
}
function scanMark(rx, ry, inView, base, c, W, labels, blocked) {
  if (!inView) {
    const text = `Scan price, ${capShort(c, base)}`, w = text.length * 5.6;
    const spots = [[CH.PX, "start", ry - 7], [CH.PX, "start", ry + 16], [W - CH.PX, "end", ry - 7], [W - CH.PX, "end", ry + 16]];
    const spot = spots.find(([sx, a, sy]) => { const x0 = a === "start" ? sx : sx - w; return sy > 12 && sy < CH.H - 4 && !blocked(x0, x0 + w, sy - 10, sy + 2) && !labels.some((l) => Math.abs(l.ly - sy) < 14 && Math.abs(l.lx - (x0 + w / 2)) < w / 2 + 30); });
    return spot ? `<text x="${spot[0]}" y="${spot[2].toFixed(1)}" text-anchor="${spot[1]}" class="sl-note">${esc(text)}</text>` : "";
  }
  const [a, lx] = anchorAt(rx, W), x0 = a === "start" ? lx : a === "end" ? lx - 48 : lx - 24, x1 = x0 + 48;
  const free = (ly) => ly > 12 && ly < CH.H - 4 && !blocked(x0, x1, ly - 10, ly + 2) && !labels.some((l) => Math.abs(l.lx - rx) < 60 && Math.abs(l.ly - ly) < 14);
  const ly = [ry - 12, ry + 22].find(free);
  return `${ly == null ? "" : `<text x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="${a}" class="sl-note">Scanned</text>`}<circle cx="${rx.toFixed(1)}" cy="${ry.toFixed(1)}" r="4.5" class="sl-ring"/>`;
}
const cursorSvg = () => `<g class="cursor" visibility="hidden"><path d="M0 ${CH.PY - 10}V${CH.H - CH.PY + 14}" class="cursor-line"/><circle r="5.5" class="cursor-dot"/><text y="${CH.PY - 16}" class="cursor-hl"></text></g>`;
let chartItems = [], chartC = null, chartIdx = -1;
function drawChart() {
  const host = $("[data-chart]");
  if (!host || !state.data) return;
  const c = coinOf(host.dataset.chart); if (!c) return;
  host.dataset.drawn = String(state.live[c.id]?.at ?? 0) + ":" + state.data.asOf;
  const foot = $("[data-chart-foot]");
  const W = Math.max(280, Math.round(host.clientWidth)), b = basisOf(c), base = c.scanPrice * b.scale;
  const r = state.ct === "candles" ? drawCandles(host, c, W, base) : drawLine(host, c, W, base);
  if (!r) { host.innerHTML = `<p class="chart-none">No ${state.ct === "candles" ? "candles" : "prices"} on record for this range yet.</p>`; chartItems = []; if (foot) foot.textContent = b.note; return; }
  chartItems = r.items; chartC = c; chartIdx = -1;
  if (foot) foot.textContent = [b.note, `Dashed line: the scan price, ${capShort(c, base)}.`, r.gaps ? "Dotted: hours with no recorded prices." : "", r.startsAt ? `Prices on record from ${clockText(r.startsAt, now())}.` : "", state.ct === "candles" ? (r.step === H ? "Hourly candles; the faded one was still forming." : "4-hour candles, built from hourly ones.") + " The dot is the latest price, separate from the candles." : ""].filter(Boolean).join(" ");
  wireScrub(host, W, c);
}
function drawLine(host, c, W, base) {
  const at = c.scannedAt, from = rangeFrom(c), pts = seriesFor(c, [at, c.scanPrice]);
  const g = scanLine(pts, { from, at, base, w: W, h: CH.H, padX: CH.PX, padY: CH.PY, stroke: 2, wash: 0.2 });
  if (!g) return null;
  const vis = g.vis, hiP = vis.reduce((a, p) => (p[1] > a[1] ? p : a)), loP = vis.reduce((a, p) => (p[1] < a[1] ? p : a));
  const label = (p, above) => { const [a, lx] = anchorAt(g.x(p[0]), W), ly = g.y(p[1]); return { a, lx, ly: above ? ly - 11 : ly + 19, text: capShort(c, p[1]) }; };
  const labels = [label(hiP, true), ...(Math.abs(g.y(loP[1]) - g.y(hiP[1])) > 24 ? [label(loP, false)] : [])];
  const crosses = (x0, x1, y0, y1) => vis.some((p) => { const px = g.x(p[0]), py = g.y(p[1]); return px >= x0 - 4 && px <= x1 + 4 && py >= y0 - 4 && py <= y1 + 4; });
  const ring = scanMark(g.x(at), g.yb, at >= g.t0, base, c, W, labels, crosses);
  const dots = callsOf(c.id).filter((k) => k.t >= g.t0 && k.t <= g.t1).map((k) => { const v = valueAt(vis, k.t); return `<circle cx="${g.x(k.t).toFixed(1)}" cy="${g.y(v).toFixed(1)}" r="3.5" class="sl-call${state.focusCall === k.t ? " on" : ""}"/>`; }).join("");
  const q = quoteOf(c), live = freshOf(c).state === "live", ex = g.x(g.end[0]).toFixed(1), ey = g.y(g.end[1]).toFixed(1), tn = g.up ? "fill-up" : "fill-dn";
  host.innerHTML = `<svg viewBox="0 0 ${W} ${CH.H}" width="${W}" height="${CH.H}" aria-hidden="true">${g.svg}${labels.map((l) => `<text x="${l.lx.toFixed(1)}" y="${l.ly.toFixed(1)}" text-anchor="${l.a}" class="sl-note">${esc(l.text)}</text>`).join("")}${ring}${dots}${live ? `<circle cx="${ex}" cy="${ey}" r="4" class="${tn} sl-ping"/>` : ""}<circle cx="${ex}" cy="${ey}" r="4" class="${tn}${q && g.end[0] === q.at && !live ? " hollow" : ""}"/>${cursorSvg()}</svg>`;
  const firstData = pts[0]?.[0];
  return { items: vis.map((p) => ({ px: g.x(p[0]), py: g.y(p[1]), t: p[0], v: p[1] })), gaps: L.gapsOf(vis).length > 0, startsAt: firstData > from + H ? firstData : null };
}
function valueAt(pts, t) {
  if (t <= pts[0][0]) return pts[0][1];
  for (let i = 1; i < pts.length; i++) if (pts[i][0] >= t) return pts[i - 1][1] + ((pts[i][1] - pts[i - 1][1]) * (t - pts[i - 1][0])) / (pts[i][0] - pts[i - 1][0] || 1);
  return pts.at(-1)[1];
}
function drawCandles(host, c, W, base) {
  const at = c.scannedAt, from = rangeFrom(c), b = basisOf(c);
  const { rows, step } = L.candleSet(state.data.candles?.[c.id] ?? [], { from, scale: b.scale, asOf: state.data.asOf });
  if (rows.length < 1 || !(base > 0)) return null;
  const q = quoteOf(c), qv = q ? q.price * b.scale : null, qt = q?.at && q.at > rows.at(-1).t ? q.at : null;
  const t0 = rows[0].t, t1 = Math.max(rows.at(-1).t + step, qt ? qt + step / 2 : 0);
  const x = (t) => CH.PX + ((t - t0) / (t1 - t0)) * (W - 2 * CH.PX);
  let lo = Math.min(base, ...rows.map((r) => r.l), qv ?? Infinity), hi = Math.max(base, ...rows.map((r) => r.h), qv ?? 0);
  if (hi - lo < hi * 0.004) { hi *= 1.01; lo *= 0.99; }
  const y = (v) => CH.PY + ((hi - v) / (hi - lo)) * (CH.H - 2 * CH.PY);
  const slot = ((W - 2 * CH.PX) * step) / (t1 - t0), bw = Math.max(1.5, Math.min(9, slot * 0.64));
  const parts = {};
  const add = (k, w, body) => { parts[k] ??= ["", ""]; parts[k][0] += w; parts[k][1] += body; };
  const items = rows.map((r) => {
    const cx = x(r.t + step / 2), kind = r.t + step <= at ? "pre" : r.c >= r.o ? "up" : "dn";
    const top = y(Math.max(r.o, r.c)), h = Math.max(1, Math.abs(y(r.o) - y(r.c)));
    add(`${kind}${r.forming ? " forming" : ""}`, `M${cx.toFixed(1)} ${y(r.h).toFixed(1)}V${y(r.l).toFixed(1)}`, `M${(cx - bw / 2).toFixed(1)} ${top.toFixed(1)}h${bw.toFixed(1)}v${h.toFixed(1)}h${(-bw).toFixed(1)}z`);
    return { px: cx, py: y(r.c), t: Math.min(r.t + step, state.data.asOf), v: r.c, hl: [r.h, r.l], r };
  });
  const hiR = rows.reduce((a, r) => (r.h > a.h ? r : a)), loR = rows.reduce((a, r) => (r.l < a.l ? r : a));
  const label = (r, v, above) => { const [a, lx] = anchorAt(x(r.t + step / 2), W); return { a, lx, ly: above ? y(v) - 9 : y(v) + 17, text: capShort(c, v) }; };
  const labels = [label(hiR, hiR.h, true), ...(loR !== hiR ? [label(loR, loR.l, false)] : [])];
  const hits = (x0, x1, y0, y1) => items.some((it) => it.px >= x0 - bw && it.px <= x1 + bw && y(it.r.h) <= y1 + 2 && y(it.r.l) >= y0 - 2);
  const yb = y(base), ring = scanMark(x(at), yb, at >= t0, base, c, W, labels, hits);
  const dots = callsOf(c.id).filter((k) => k.t >= t0 && k.t <= t1).map((k) => { const r = rows.find((q2) => k.t >= q2.t && k.t < q2.t + step) ?? rows.at(-1); return `<circle cx="${x(r.t + step / 2).toFixed(1)}" cy="${(y(r.h) - 7).toFixed(1)}" r="3" class="sl-call${state.focusCall === k.t ? " on" : ""}"/>`; }).join("");
  // The latest price, drawn as itself: a dot at the moment it was observed, never folded into a candle.
  let quoteMark = "";
  if (qv) {
    const qx = qt ? x(qt) : items.at(-1).px, live = freshOf(c).state === "live";
    quoteMark = `<path d="M${(items.at(-1).px + bw / 2 + 2).toFixed(1)} ${y(qv).toFixed(1)}H${qx.toFixed(1)}" class="q-line"/>${live ? `<circle cx="${qx.toFixed(1)}" cy="${y(qv).toFixed(1)}" r="4" class="q-dot sl-ping"/>` : ""}<circle cx="${qx.toFixed(1)}" cy="${y(qv).toFixed(1)}" r="4" class="q-dot${live ? "" : " hollow"}"/>`;
    if (qt) items.push({ px: qx, py: y(qv), t: qt, v: qv, quote: true });
  }
  host.innerHTML = `<svg viewBox="0 0 ${W} ${CH.H}" width="${W}" height="${CH.H}" aria-hidden="true"><path d="M${CH.PX} ${yb.toFixed(1)}H${W - CH.PX}" class="sl-base"/>${Object.entries(parts).map(([k, [w, body]]) => `<path d="${w}" class="cd-wick ${k}"/><path d="${body}" class="cd-body ${k}"/>`).join("")}${labels.map((l) => `<text x="${l.lx.toFixed(1)}" y="${l.ly.toFixed(1)}" text-anchor="${l.a}" class="sl-note">${esc(l.text)}</text>`).join("")}${ring}${dots}${quoteMark}${cursorSvg()}</svg>`;
  const gaps = rows.some((r, i) => i && r.t - rows[i - 1].t > step);
  return { items, step, gaps, startsAt: rows[0].t > from + step ? rows[0].t : null };
}
/** Reading the chart: drag a finger or pointer along it, or focus it and use the arrow keys. The header follows. */
function wireScrub(host, W, c) {
  const svg = $("svg", host); if (!svg) return;
  const cur = $(".cursor", svg), line = $(".cursor-line", cur), dot = $(".cursor-dot", cur), tag = $(".cursor-hl", cur);
  const show = (i, announce = false) => {
    if (i === chartIdx || !chartItems[i]) return;
    chartIdx = i;
    const it = chartItems[i];
    line.setAttribute("transform", `translate(${it.px.toFixed(1)} 0)`);
    dot.setAttribute("cx", it.px.toFixed(1)); dot.setAttribute("cy", it.py.toFixed(1));
    tag.textContent = it.hl ? `High ${capShort(c, it.hl[0])}, low ${capShort(c, it.hl[1])}` : "";
    const [a, tx] = anchorAt(it.px, W); tag.setAttribute("x", tx.toFixed(1)); tag.setAttribute("text-anchor", a);
    cur.setAttribute("visibility", "visible");
    const text = setQuote(c, it);
    if (announce) { const lv = $("#chart-live"); if (lv) lv.textContent = text; }
    haptic.pick();
  };
  const nearest = (clientX) => { const r = host.getBoundingClientRect(), px = ((clientX - r.left) / r.width) * W; let best = 0; chartItems.forEach((it, i) => { if (Math.abs(it.px - px) < Math.abs(chartItems[best].px - px)) best = i; }); return best; };
  const end = () => { if (!state.scrubbing) return; state.scrubbing = false; chartIdx = -1; cur.setAttribute("visibility", "hidden"); setQuote(c, null); if (host.dataset.stale) { delete host.dataset.stale; drawChart(); } };
  host.onpointerdown = (e) => { if (!chartItems.length) return; state.scrubbing = true; safely(() => host.setPointerCapture(e.pointerId)); show(nearest(e.clientX)); };
  host.onpointermove = (e) => { if (!chartItems.length) return; if (state.scrubbing || e.pointerType === "mouse") { state.scrubbing = true; show(nearest(e.clientX)); } };
  host.onpointerup = host.onpointercancel = host.onpointerleave = (e) => { if (e.type === "pointerleave" && e.pointerType !== "mouse") return; end(); };
  host.onkeydown = (e) => {
    if (!chartItems.length) return;
    const last = chartItems.length - 1, i = chartIdx;
    const next = i < 0 ? last : { ArrowLeft: Math.max(0, i - 1), ArrowRight: Math.min(last, i + 1), Home: 0, End: last }[e.key];
    if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) { e.preventDefault(); state.scrubbing = true; show(next, true); }
    else if (e.key === "Escape" && state.scrubbing) { e.preventDefault(); e.stopPropagation(); end(); }
  };
  host.onblur = end;
}
/** The header's number: the latest price, or the moment under the finger. Returns the words, for screen readers. */
function setQuote(c, it = null) {
  const big = $("[data-quote]"), sub = $("[data-quote-sub]");
  if (!big || !c || big.dataset.quote !== c.id) return "";
  const base = c.scanPrice * basisOf(c).scale;
  if (!it) {
    const text = capText(c, capOf(c)), prev = state.live[c.id]?.prev;
    if (big.textContent !== text && big.dataset.ticked && !big.dataset.held && prev != null) flash(big, priceOf(c) >= prev);
    big.textContent = text; delete big.dataset.held;
    if (state.live[c.id]) big.dataset.ticked = "1";
    const ch = change24Of(c);
    sub.innerHTML = `<span data-ch24-line="${esc(c.id)}">${Number.isFinite(ch) ? `<b class="${ch >= 0 ? "up" : "down"}">${pct(ch / 100)}</b> in the last 24 hours` : "No 24-hour change on record"}</span>`;
    return "";
  }
  big.textContent = capText(c, it.v); big.dataset.held = "1";
  const x = it.v / base, when = it.quote ? `latest price, ${ago(it.t, now())}` : clockText(it.t, now());
  const call = callsOf(c.id).find((k) => Math.abs(k.t - it.t) < 30 * 60_000);
  const words = Math.abs(it.t - c.scannedAt) < 60_000 ? `The group scanned it, ${when}` : `${moveText(x)} ${it.t < c.scannedAt ? "against the scan price" : "since the scan"}, ${when}${call ? `. ${shortLabel(call.label)}` : ""}`;
  sub.innerHTML = Math.abs(it.t - c.scannedAt) < 60_000 ? esc(words) : `<b class="${toneOf(x)}">${moveText(x)}</b> ${esc(words.slice(moveText(x).length + 1))}`;
  return `${capText(c, it.v)}. ${words}`;
}
function flash(el, up) { el.classList.remove("flash-up", "flash-down"); void el.offsetWidth; el.classList.add(up ? "flash-up" : "flash-down"); setTimeout(() => el.classList.remove("flash-up", "flash-down"), 650); }

// ── Shell, render, patch ──────────────────────────────────────────────────
function shell() {
  document.getElementById("app").innerHTML = `
  <div class="app-root" id="root">
    <header class="nav" id="nav"><div class="nav-in"><div id="nav-left"></div><div class="nav-title" id="nav-title" aria-hidden="true"></div><button class="icon-btn press" id="search-btn" aria-label="Search coins">${ICON.search}</button></div>${SAMPLE ? `<div class="sample-band" role="note">Sample data. Not a real group, not real prices.</div>` : ""}</header>
    <main id="view" tabindex="-1"></main>
    <nav class="tabs" id="tabs" aria-label="Sections">${[["today", "Today"], ["coins", "Coins"], ["alerts", "Alerts"], ["record", "Record"]].map(([k, l]) => `<button class="tab" data-tab="${k}">${ICON[k]}<span>${l}</span></button>`).join("")}</nav>
    <div class="dock" id="dock" aria-hidden="true"></div>
  </div>
  <div class="notice" id="notice" role="status" aria-live="polite"></div>`;
  addEventListener("scroll", () => $("#nav")?.classList.toggle("scrolled", scrollY > 28), { passive: true });
  let rz = 0;
  addEventListener("resize", () => { cancelAnimationFrame(rz); rz = requestAnimationFrame(() => { if (!state.scrubbing) drawChart(); }); }, { passive: true });
  document.addEventListener("click", onClick);
  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) { refreshGroup(); refreshLive(); } });
}
function navLeft() {
  if (state.tab === "coin") return inTg && can("6.1") ? "" : `<button class="back-btn press" id="back" aria-label="Back">${ICON.back}<span>${esc(state.from?.label ?? "Back")}</span></button>`;
  const g = state.groups.find((x) => String(x.id) === String(state.groupId));
  const many = state.groups.length > 1;
  return `<button class="group-btn${many ? " press" : ""}" id="group-btn" ${many ? 'aria-haspopup="dialog"' : 'aria-disabled="true"'} aria-label="${esc(titleOf(g))}${many ? ". Switch group" : ""}"><img src="${esc(photoOf(g))}" alt=""><span>${esc(titleOf(g))}</span>${many ? ICON.chevron : ""}</button>`;
}
const VIEWS = { today: viewToday, coins: viewCoins, alerts: viewAlerts, record: viewRecord };
/** A whole screen, for navigation and for changes the person asked for. Background updates use patch() instead. */
function render({ quiet = false, transition = null } = {}) {
  if (!state.data) return;
  const view = $("#view"), y = scrollY;
  const html = state.tab === "coin" ? viewCoin(state.coinId) : (VIEWS[state.tab] ?? viewToday)();
  view.innerHTML = `<div class="${quiet ? "" : transition === "push" ? "push" : "enter"}">${html}</div>`;
  if (quiet) scrollTo(0, y);
  $("#nav-left").innerHTML = navLeft();
  const coin = state.tab === "coin" ? coinOf(state.coinId) : null;
  $("#nav-title").textContent = coin ? `$${coin.symbol}` : { today: "Today", coins: "Coins", alerts: "Alerts", record: "Track record" }[state.tab] ?? "";
  for (const t of $$(".tab")) t.setAttribute("aria-current", t.dataset.tab === (state.tab === "coin" ? state.from?.tab : state.tab) ? "page" : "false");
  $("#tabs").classList.toggle("hidden", Boolean(coin));
  const dock = $("#dock");
  if (coin) dock.innerHTML = `<button class="btn btn-primary press" data-dex="${esc(coin.id)}">${ICON.out}<span>Open on DexScreener</span></button><button class="btn btn-plain btn-icon press" data-copy="${esc(coin.id)}" aria-label="Copy contract"><span class="swap">${ICON.copy}${ICON.done}</span></button>`;
  dock.classList.toggle("on", Boolean(coin)); dock.setAttribute("aria-hidden", String(!coin));
  syncBack();
  if (coin) requestAnimationFrame(() => { drawChart(); if (state.focusCall) $(".ev.focus")?.scrollIntoView({ block: "center", behavior: "instant" }); });
}
/** Background updates: new numbers into what's drawn, nothing rebuilt, nothing moved, focus and gestures untouched. */
function patch() {
  if (!state.data) return;
  const mark = (el, x) => { el.textContent = moveText(x); el.classList.remove("up", "down", "flat"); el.classList.add(toneOf(x)); };
  for (const el of $$("[data-since]")) { const c = coinOf(el.dataset.since); if (c) mark(el, sinceOf(c)); }
  for (const el of $$("[data-after]")) { const c = coinOf(el.dataset.after), from = Number(el.dataset.from); if (c && from > 0) mark(el, priceOf(c) / from); }
  for (const el of $$("[data-mc]")) { const c = coinOf(el.dataset.mc); if (!c) continue; const t = capShort(c, capOf(c)); if (el.textContent !== t) { if (el.dataset.ticked && state.live[c.id]?.prev != null) flash(el, priceOf(c) >= state.live[c.id].prev); el.textContent = t; } if (state.live[c.id]) el.dataset.ticked = "1"; }
  for (const el of $$("[data-ch24]")) { const c = coinOf(el.dataset.ch24); if (!c) continue; const ch = change24Of(c); el.textContent = pct(ch / 100); el.classList.toggle("up", ch >= 0); el.classList.toggle("down", ch < 0); }
  for (const el of $$("[data-spark]")) {
    const c = coinOf(el.dataset.spark), l = c && state.live[c.id], v = `${l?.at ?? 0}:${state.data.asOf}`;
    if (c && el.dataset.drawn !== v) { el.innerHTML = sparkSvg(c, Number(el.dataset.at), Number(el.dataset.base)); el.dataset.drawn = v; }
  }
  const fa = $("[data-fresh-app]");
  if (fa) { const f = appFreshness(); fa.className = `fresh f-${f.state}`; fa.querySelector("span").textContent = f.text; }
  for (const el of $$("[data-fresh]")) { const c = coinOf(el.dataset.fresh); if (!c) continue; const f = freshOf(c); el.className = `fresh-tag f-${f.state}`; el.lastChild.textContent = f.label; }
  for (const el of $$("[data-pending-slot]")) { const k = el.dataset.pendingSlot; const html = pendingPill(k); if (el.outerHTML !== html) el.outerHTML = html; }
  const coin = state.tab === "coin" ? coinOf(state.coinId) : null;
  if (coin) {
    if (!state.scrubbing) setQuote(coin, null);
    const sb = $("[data-since-block]"); if (sb) { const h = sinceBlock(coin); if (sb.innerHTML !== h) sb.innerHTML = h; }
    const ck = $("[data-checks]");
    if (ck && !ck.contains(document.activeElement)) { const h = checksHtml(coin); if (ck.dataset.sig !== h) { ck.innerHTML = h; ck.dataset.sig = h; } }
    const host = $("[data-chart]"), v = String(state.live[coin.id]?.at ?? 0) + ":" + state.data.asOf;
    if (host && host.dataset.drawn !== v) { if (state.scrubbing) host.dataset.stale = "1"; else drawChart(); }
  }
}
/** New group data from a background refresh: lists hold still (what changed waits behind a pill), screens are patched. */
function refreshLists() {
  if (state.tab === "today") {
    const sections = liveSections();
    for (const key of Object.keys(state.order)) {
      if (key === "look") { const look = L.attention({ coins: state.data.coins, todayIds: state.data.today, calls: state.data.calls ?? [], now: now(), priceOf }); listOrder(key, look.map((a) => a.id)); }
      else if (key.startsWith("today:")) listOrder(key, todayIds(key.slice(6), sections));
    }
  } else if (state.tab === "coins") listOrder(`coins:${state.sort}`, coinsIds());
}

// ── Data: groups, refreshes, live prices ──────────────────────────────────
function setData(data) {
  // Coins that drop out of the feed stay readable on a screen that shows them, until the person moves on.
  for (const c of state.data?.coins ?? []) state.kept.set(c.id, c);
  state.data = data;
  state.byId = new Map((data.coins ?? []).map((c) => [c.id, c]));
  if (state.kept.size > 400) state.kept = new Map([...state.kept].slice(-200));
}
function resetForGroup() { state.order = {}; state.pending = {}; state.kept = new Map(); state.filter = "all"; state.kind = "all"; state.todayAll = false; state.coinsShown = 40; state.scroll = {}; }
async function switchGroup(id) {
  if (String(id) === String(state.groupId) && state.data && !state.switching) return;
  const prev = state.groupId, prevData = state.data;
  state.groupId = id; state.switching = true;
  if (state.tab === "coin") { state.tab = state.from?.tab ?? "today"; state.coinId = null; }
  resetForGroup();
  $("#nav-left").innerHTML = navLeft();
  $("#view").innerHTML = skeleton(); scrollTo(0, 0); syncBack();
  try {
    const r = await loader.load(id);
    if (r.stale) return; // a later switch took over; its answer will render
    setData(r.data); state.switching = false; store.set("group", id);
    render(); refreshLive(); checkPaid();
  } catch (err) {
    state.switching = false;
    if (String(state.groupId) !== String(id)) return;
    if (err.status === 403) state.groups = state.groups.filter((g) => String(g.id) !== String(id));
    state.groupId = prev; state.data = null;
    if (prevData) { setData(prevData); render(); } else return showProblem(err.status);
    note(err.status === 403 ? "You're not in that group any more, so its coins are hidden." : err.status === 401 ? "Telegram's sign-in expired. Close and reopen the app." : "Couldn't load that group. Try again in a moment.", true);
  }
}
let groupTimer = 0;
async function refreshGroup() {
  clearTimeout(groupTimer); groupTimer = setTimeout(refreshGroup, 60_000);
  if (!state.booted || state.switching || document.hidden || !state.groupId) return;
  const id = state.groupId;
  try {
    const r = await loader.load(id);
    if (r.stale || String(id) !== String(state.groupId) || state.switching) return;
    setData(r.data); refreshLists(); patch();
  } catch (err) { if (err.status === 401 || err.status === 403) note(err.status === 401 ? "Telegram's sign-in expired. Close and reopen the app to refresh." : "You're no longer in this group.", true); }
}
let liveTimer = 0;
function scheduleLive() { clearTimeout(liveTimer); liveTimer = setTimeout(() => refreshLive(), state.liveDelay); }
/** Prices for what's on screen. "Live" lasts only while this works; failures back off and say so. */
async function refreshLive({ ids: only = null, force = false } = {}) {
  scheduleLive();
  if (document.hidden || !state.data || state.switching) return;
  if (!only && !force && performance.now() - (state.liveAsked ?? -1e9) < 4000) return;
  state.liveAsked = performance.now();
  const ids = only ?? [...new Set($$("[data-id], [data-quote]").map((el) => el.dataset.id ?? el.dataset.quote))];
  const coins = ids.map(coinOf).filter(Boolean);
  if (!coins.length) return;
  let ok = false;
  try {
    const got = mock ? await mock.quotes(coins.map((c) => c.id)) : await dexQuotes(coins);
    const t = now();
    for (const c of coins) {
      const q = got[c.id]; if (!q) continue;
      state.live[c.id] = { price: q.price, change24: q.change24, at: t, prev: state.live[c.id]?.price ?? c.price };
      if (!mock && q.imageUrl && /^https:\/\//.test(q.imageUrl) && state.logos[c.id] !== q.imageUrl) { state.logos[c.id] = q.imageUrl; paintLogo(c.id); }
    }
    ok = true;
  } catch { ok = false; }
  state.liveOk = ok;
  if (ok) { state.liveLastOk = now(); state.liveEver = true; state.liveDelay = 20_000; }
  else state.liveDelay = Math.min(160_000, state.liveDelay * 2);
  if (!mock) { const keys = Object.keys(state.logos); if (keys.length > 600) for (const k of keys.slice(0, keys.length - 600)) delete state.logos[k]; store.set("logos", state.logos); }
  patch();
  scheduleLive();
}
async function dexQuotes(coins) {
  const byChain = new Map(), out = {};
  for (const c of coins) { if (!byChain.has(c.chain)) byChain.set(c.chain, []); byChain.get(c.chain).push(c); }
  let answered = 0, asked = 0;
  await Promise.all([...byChain].flatMap(([chain, list]) => {
    const jobs = [];
    for (let i = 0; i < list.length; i += 30) {
      const batch = list.slice(i, i + 30); asked++;
      jobs.push(fetch(`https://api.dexscreener.com/tokens/v1/${encodeURIComponent(chain)}/${batch.map((c) => encodeURIComponent(c.id)).join(",")}`, { cache: "no-store" })
        .then((r) => { if (!r.ok) throw new Error(String(r.status)); return r.json(); })
        .then((pairs) => {
          answered++;
          for (const c of batch) {
            const mine = (Array.isArray(pairs) ? pairs : []).filter((p) => String(p.baseToken?.address ?? "").toLowerCase() === c.id.toLowerCase() && Number(p.priceUsd) > 0);
            const pair = mine.find((p) => c.pair && String(p.pairAddress).toLowerCase() === String(c.pair).toLowerCase()) ?? mine.sort((a, b) => (b.liquidity?.usd ?? 0) - (a.liquidity?.usd ?? 0))[0];
            if (pair) out[c.id] = { price: Number(pair.priceUsd), change24: Number(pair.priceChange?.h24), imageUrl: pair.info?.imageUrl };
          }
        }).catch(() => {}));
    }
    return jobs;
  }));
  if (asked && !answered) throw new Error("no answers");
  return out;
}
/** DexScreener's paid-profile records for today's coins, a few at a time; a failure is remembered as a failure. */
async function checkPaid() {
  const t = now(), gid = state.groupId;
  const todo = (state.data?.today ?? []).map(coinOf).filter((c) => c && !c.dexPaid && !(state.paid[c.id] && (state.paid[c.id].paid || t - state.paid[c.id].at < H))).slice(0, 60);
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async (c) => {
      try {
        if (mock) { const r = await mock.paid(c.id); state.paid[c.id] = { paid: r.paid, since: r.since, at: now() }; return; }
        const r = await fetch(`https://api.dexscreener.com/orders/v1/${encodeURIComponent(c.chain)}/${encodeURIComponent(c.id)}`, { cache: "no-store" });
        if (!r.ok) throw new Error(String(r.status));
        const j = await r.json(), o = (j?.orders ?? []).find((x) => x.type === "tokenProfile" && x.status === "approved");
        state.paid[c.id] = { paid: Boolean(o), since: o?.paymentTimestamp ?? null, at: now() };
      } catch { state.paid[c.id] = { failed: true, at: now() }; }
    }));
  }
  if (!mock) { const keys = Object.keys(state.paid); if (keys.length > 800) for (const k of keys.slice(0, keys.length - 800)) delete state.paid[k]; store.set("paid", state.paid); }
  if (String(gid) === String(state.groupId)) { refreshLists(); patch(); }
}

// ── Navigation ────────────────────────────────────────────────────────────
function go(tab) {
  if (state.tab === tab) { scrollTo({ top: 0, behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth" }); return; }
  haptic.pick();
  if (state.tab !== "coin") state.scroll[state.tab] = scrollY;
  state.tab = tab; state.coinId = null;
  render();
  scrollTo(0, state.scroll[tab] ?? 0);
  refreshLive();
}
const TAB_LABEL = { today: "Today", coins: "Coins", alerts: "Alerts", record: "Record" };
function openCoin(id, { call = null, fromSearch = false } = {}) {
  haptic.tap();
  if (state.tab !== "coin") { state.scroll[state.tab] = scrollY; state.from = { tab: state.tab, label: TAB_LABEL[state.tab], search: fromSearch, opener: id }; }
  state.tab = "coin"; state.coinId = id; state.tf = "scan"; state.scrubbing = false; state.focusCall = call;
  scrollTo(0, 0);
  render({ transition: "push" });
  $("#view")?.focus({ preventScroll: true });
  refreshLive({ ids: [id] });
}
function goBack() {
  if (state.modals.length) return closeModal();
  if (state.tab !== "coin") return;
  const from = state.from ?? { tab: "today" };
  state.tab = from.tab; state.coinId = null; state.focusCall = null; state.scrubbing = false;
  render({ quiet: true });
  scrollTo(0, state.scroll[from.tab] ?? 0);
  if (from.search) openSearch({ resume: true });
  else $(`[data-open="${CSS.escape(from.opener ?? "")}"]`)?.focus({ preventScroll: true });
}
function syncBack() {
  if (!(inTg && can("6.1"))) return;
  safely(() => (state.tab === "coin" || state.modals.length ? tg.BackButton.show() : tg.BackButton.hide()));
}

// ── Modals: focus in, background still, Escape and Telegram's Back close ──
let lockedY = 0;
function openModal(el, { onClose, focus, opener = document.activeElement } = {}) {
  if (!state.modals.length) {
    lockedY = scrollY;
    document.body.style.top = `-${lockedY}px`;
    document.body.classList.add("locked");
    $("#root").inert = true; $("#root").setAttribute("aria-hidden", "true");
  }
  state.modals.push({ el, onClose, opener });
  el.setAttribute("aria-modal", "true");
  if (!el.isConnected) document.body.append(el);
  el.hidden = false;
  requestAnimationFrame(() => { el.classList.add("on"); (focus?.() ?? el.querySelector("[autofocus], button, input"))?.focus({ preventScroll: true }); });
  syncBack();
}
function closeModal({ keep = false, restoreFocus = true } = {}) {
  const m = state.modals.pop(); if (!m) return;
  m.el.classList.remove("on");
  setTimeout(() => { if (m.el.classList.contains("on")) return; if (keep) m.el.hidden = true; else m.el.remove(); }, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 220);
  if (!state.modals.length) {
    $("#root").inert = false; $("#root").removeAttribute("aria-hidden");
    document.body.classList.remove("locked"); document.body.style.top = "";
    scrollTo(0, lockedY);
  }
  m.onClose?.();
  if (restoreFocus && m.opener?.isConnected) m.opener.focus({ preventScroll: true });
  syncBack();
}
function onKey(e) {
  const top = state.modals.at(-1);
  if (e.key === "Escape") { if (top) { e.preventDefault(); closeModal(); } else if (state.tab === "coin" && !state.scrubbing) { e.preventDefault(); goBack(); } return; }
  if (e.key !== "Tab" || !top) return;
  const f = $$('button:not([disabled]), input, a[href], [tabindex]:not([tabindex="-1"])', top.el).filter((x) => !x.hidden && x.offsetParent !== null);
  if (!f.length) return;
  const first = f[0], last = f.at(-1);
  if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
  else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
}

// ── Search: keeps its words and place while you look at a result ──────────
let searchEl = null;
function openSearch({ resume = false } = {}) {
  if (!resume) haptic.tap();
  if (!searchEl) {
    searchEl = document.createElement("div");
    searchEl.className = "search"; searchEl.setAttribute("role", "dialog"); searchEl.setAttribute("aria-label", "Search coins");
    searchEl.innerHTML = `<div class="search-bar"><label class="field"><span class="sr">Search coins</span>${ICON.search}<input type="search" id="q" placeholder="Ticker, name, contract or @dev" autocomplete="off" autocapitalize="off" spellcheck="false" enterkeyhint="search"><button class="icon-btn small" id="q-clear" aria-label="Clear search" hidden>${ICON.clear}</button></label><button class="text-btn" id="q-cancel">Done</button></div><div class="search-body" id="q-body"></div>`;
    const input = $("#q", searchEl);
    let tmr = 0;
    input.addEventListener("input", () => { clearTimeout(tmr); tmr = setTimeout(() => { state.q = input.value; $("#q-body").scrollTop = 0; drawSearch(); }, 70); });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { remember(input.value); input.blur(); } });
    searchEl.addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      e.stopPropagation();
      if (b.id === "q-cancel") return closeSearch();
      if (b.id === "q-clear") { state.q = ""; input.value = ""; drawSearch(); input.focus(); return; }
      if (b.dataset.recent != null) { state.q = b.dataset.recent; input.value = state.q; drawSearch(); return; }
      if (b.id === "recent-clear") { state.recent = []; store.set("recent", []); drawSearch(); return; }
      if (b.dataset.pick) { remember(state.q); state.searchScroll = $("#q-body").scrollTop; state.searchPick = b.dataset.pick; closeModal({ keep: true, restoreFocus: false }); openCoin(b.dataset.pick, { fromSearch: true }); return; }
      if (b.dataset.copyq) copyText(b.dataset.copyq, b);
    });
  }
  $("#q", searchEl).value = state.q;
  drawSearch();
  openModal(searchEl, { opener: $("#search-btn"), focus: () => (resume && state.searchPick ? $(`[data-pick="${CSS.escape(state.searchPick)}"]`, searchEl) : null) ?? $("#q", searchEl) });
  if (resume) requestAnimationFrame(() => { $("#q-body", searchEl).scrollTop = state.searchScroll ?? 0; });
}
function closeSearch() { state.searchPick = null; state.searchScroll = 0; closeModal({ keep: true }); }
function remember(q) { q = q.trim(); if (!q) return; state.recent = [q, ...state.recent.filter((r) => r.toLowerCase() !== q.toLowerCase())].slice(0, 6); store.set("recent", state.recent); }
function drawSearch() {
  const body = $("#q-body"); if (!body || !state.data) return;
  $("#q-clear").hidden = !state.q;
  const raw = state.q.trim(), q = raw.replace(/^\$/, "").toLowerCase(), g = esc(name());
  if (!q) {
    body.innerHTML = `${state.recent.length ? `<div class="list-head row-head"><span>Recent</span><button class="text-btn small" id="recent-clear">Clear</button></div><div class="list">${state.recent.map((r) => `<button class="row slim" data-recent="${esc(r)}"><span class="lg ico">${ICON.clock}</span><span class="row-main"><span class="sym plain">${esc(r)}</span></span></button>`).join("")}</div>` : ""}<p class="rule">Search all ${state.data.coins.length} coins ${g} scanned in the last 30 days.</p>`;
    return;
  }
  const isContract = /^0x[0-9a-f]{40}$/i.test(raw) || /^[1-9A-HJ-NP-Za-km-z]{32,48}$/.test(raw);
  const score = (c) => { const s = String(c.symbol).toLowerCase(), n = String(c.name ?? "").toLowerCase(); if (s === q) return 0; if (s.startsWith(q)) return 1; if (n.startsWith(q)) return 2; if (q.length >= 2 && (s.includes(q) || n.includes(q))) return 3; if (q.length >= 4 && c.id.toLowerCase().includes(q)) return 4; if (q.startsWith("@") && c.dev && `@${c.dev.handle}`.toLowerCase().startsWith(q)) return 5; return 9; };
  const hits = state.data.coins.map((c) => [score(c), c]).filter(([s]) => s < 9).sort((a, b) => a[0] - b[0] || b[1].scannedAt - a[1].scannedAt).slice(0, 50).map(([, c]) => c);
  if (hits.length) { body.innerHTML = `<div class="list-head row-head"><span>${hits.length === 50 ? "First 50" : hits.length} in ${g}</span><span>Since scan</span></div><div class="list">${hits.map((c) => coinRow(c, esc(`${chainName(c.chain)}, scanned ${ago(c.scannedAt, now())}`), { attrs: `data-pick="${esc(c.id)}"` })).join("")}</div>`; return; }
  body.innerHTML = isContract
    ? `<div class="empty-state"><h2 class="small-h">Not tracked in ${g}</h2><p>Paste it in the group chat and Trackback starts watching it.</p><button class="btn btn-quiet press" data-copyq="${esc(raw)}">${ICON.copy}<span>Copy contract</span></button></div>`
    : `<div class="empty-state"><h2 class="small-h">No coin matches “${esc(raw)}”</h2><p>Try a ticker, a name, a contract or a dev's @handle.</p></div>`;
}

// ── Groups ────────────────────────────────────────────────────────────────
function openGroups() {
  haptic.tap();
  const el = document.createElement("div");
  el.className = "sheet-wrap";
  el.setAttribute("role", "dialog"); el.setAttribute("aria-labelledby", "groups-h");
  el.innerHTML = `<div class="scrim" data-dismiss></div><div class="sheet"><div class="grabber" aria-hidden="true"></div><h2 id="groups-h">Your groups</h2><p class="sheet-sub">Only groups you're in.</p><div class="list">${state.groups.map((g) => { const on = String(g.id) === String(state.groupId); return `<button class="row group-row${on ? " on" : ""}" data-group="${esc(g.id)}" aria-current="${on}"><img class="gphoto" src="${esc(photoOf(g))}" alt=""><span class="row-main"><span class="sym plain">${esc(titleOf(g))}</span>${on ? `<span class="meta">Showing now</span>` : ""}</span>${on ? `<span class="tick">${ICON.check}</span>` : ""}</button>`; }).join("")}</div></div>`;
  el.addEventListener("click", (e) => {
    if (e.target.closest("[data-dismiss]")) { closeModal(); return; }
    const b = e.target.closest("[data-group]"); if (!b) return;
    e.stopPropagation();
    const id = state.groups.find((g) => String(g.id) === b.dataset.group)?.id;
    closeModal({ restoreFocus: false });
    if (id != null && String(id) !== String(state.groupId)) { haptic.pick(); switchGroup(id); }
    $("#group-btn")?.focus({ preventScroll: true });
  });
  openModal(el, { opener: $("#group-btn"), focus: () => $(".group-row.on", el) ?? $(".group-row", el) });
}

// ── Copying and links: every outcome handled ──────────────────────────────
async function copyText(text, btn = null) {
  let ok = false;
  try { if (navigator.clipboard?.writeText && window.isSecureContext) { await navigator.clipboard.writeText(text); ok = true; } } catch {}
  if (!ok) {
    try {
      const ta = Object.assign(document.createElement("textarea"), { value: text, readOnly: true });
      ta.style.cssText = "position:fixed;top:0;left:0;opacity:0;pointer-events:none";
      document.body.append(ta); ta.select(); ok = document.execCommand?.("copy") === true; ta.remove();
    } catch {}
  }
  if (ok) { haptic.ok(); if (btn) { btn.classList.add("done"); clearTimeout(btn._t); btn._t = setTimeout(() => btn.classList.remove("done"), 1600); } note("Contract copied"); return true; }
  haptic.warn();
  showManual("Copy it yourself", "Copying isn't available here. The contract is selected below: press and hold it, then choose Copy.", `<input class="manual" readonly value="${esc(text)}" aria-label="Contract">`, btn);
  return false;
}
function openExternal(url) {
  if (!/^https:\/\//.test(url)) return note("That link doesn't look safe to open.", true);
  haptic.tap();
  if (inTg && typeof tg.openLink === "function") { try { tg.openLink(url); return; } catch {} }
  const w = window.open(url, "_blank", "noopener,noreferrer");
  if (!w) showManual("Open the link", "The browser blocked it. Tap the link below instead.", `<a class="btn btn-quiet" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${ICON.out}<span>${esc(url.replace(/^https:\/\//, "").slice(0, 48))}</span></a>`);
}
function showManual(title, text, inner, opener = document.activeElement) {
  const el = document.createElement("div");
  el.className = "sheet-wrap"; el.setAttribute("role", "dialog"); el.setAttribute("aria-labelledby", "manual-h");
  el.innerHTML = `<div class="scrim" data-dismiss></div><div class="sheet"><div class="grabber" aria-hidden="true"></div><h2 id="manual-h">${esc(title)}</h2><p class="sheet-sub">${esc(text)}</p><div class="manual-box">${inner}</div><button class="btn btn-plain press" data-dismiss>Close</button></div>`;
  el.addEventListener("click", (e) => { if (e.target.closest("[data-dismiss]")) closeModal(); });
  openModal(el, { opener, focus: () => { const i = $(".manual", el); if (i) { i.focus(); i.setSelectionRange(0, i.value.length); } return i ?? $("a, button", el); } });
}
function note(text, warn = false) {
  const n = $("#notice"); if (!n) return;
  n.textContent = text; n.classList.toggle("warn", warn); n.classList.add("on");
  clearTimeout(note.t); note.t = setTimeout(() => n.classList.remove("on"), warn ? 3600 : 1800);
}

function onClick(e) {
  const t = e.target.closest("button, a[data-tab]");
  if (!t || t.closest(".search, .sheet-wrap")) return;
  const d = t.dataset;
  if (d.tab) return go(d.tab);
  if (d.open) return openCoin(d.open, { call: d.call ? Number(d.call) : null });
  if (d.filter) { if (state.filter !== d.filter) { haptic.pick(); state.filter = d.filter; state.todayAll = false; render({ quiet: true }); refreshLive(); } return; }
  if (d.kind) { if (state.kind !== d.kind) { haptic.pick(); state.kind = d.kind; render({ quiet: true }); refreshLive(); } return; }
  if (d.sort) { if (state.sort !== d.sort) { haptic.pick(); state.sort = d.sort; store.set("sort", d.sort); state.coinsShown = 40; render({ quiet: true }); refreshLive(); } return; }
  if (d.apply) return applyPending(d.apply);
  if ("moreToday" in d) { haptic.pick(); state.todayAll = !state.todayAll; render({ quiet: true }); refreshLive(); return; }
  if ("moreCoins" in d) { haptic.pick(); state.coinsShown += 40; render({ quiet: true }); refreshLive(); return; }
  if (d.toggle) {
    const open = !state.expanded.has(d.toggle);
    open ? state.expanded.add(d.toggle) : state.expanded.delete(d.toggle);
    t.setAttribute("aria-expanded", String(open));
    const body = document.getElementById(t.getAttribute("aria-controls")); if (body) body.hidden = !open;
    const ck = $("[data-checks]"); if (ck) ck.dataset.sig = "";
    return;
  }
  if (d.tf) { if (state.tf !== d.tf) { haptic.pick(); state.tf = d.tf; for (const b of $$("[data-tf]")) b.setAttribute("aria-pressed", String(b.dataset.tf === d.tf)); drawChart(); } return; }
  if (d.ct) { if (state.ct !== d.ct) { haptic.pick(); state.ct = d.ct; store.set("chart", d.ct); for (const b of $$("[data-ct]")) b.setAttribute("aria-pressed", String(b.dataset.ct === d.ct)); drawChart(); } return; }
  if (d.dex) { const c = coinOf(d.dex); if (!c) return; return openExternal(c.url && /^https:\/\/dexscreener\.com\//.test(c.url) ? c.url : `https://dexscreener.com/${encodeURIComponent(c.chain)}/${encodeURIComponent(c.id)}`); }
  if (d.x) return openExternal(`https://x.com/${encodeURIComponent(d.x)}`);
  if (d.copy) return copyText(d.copy, t);
  if (t.id === "back") return goBack();
  if (t.id === "search-btn") return openSearch();
  if (t.id === "group-btn" && state.groups.length > 1) return openGroups();
}

// ── Launch, onboarding, problems ──────────────────────────────────────────
function skeleton() {
  const row = `<div class="row static"><span class="skel" style="width:40px;height:40px;border-radius:50%;flex:none"></span><span class="row-main"><span class="skel" style="width:42%;height:15px"></span><span class="skel" style="width:64%;height:11px;margin-top:8px"></span></span><span class="skel" style="width:56px;height:22px;flex:none"></span><span class="skel" style="width:48px;height:15px;flex:none"></span></div>`;
  return `<div class="head" aria-busy="true"><span class="skel" style="width:120px;height:34px"></span><span class="skel" style="width:62%;height:13px;margin-top:12px"></span></div><div class="list" style="margin-top:28px">${row.repeat(7)}</div>`;
}
function showSplash() {
  const el = document.createElement("div");
  el.className = "splash";
  el.innerHTML = `<img src="logo.jpg" alt=""><div class="word">Trackback</div><div class="status" role="status"><div class="loader" aria-hidden="true"><i></i></div>Loading your groups</div>`;
  document.body.append(el);
  return el;
}
function hideSplash(el) { el.classList.add("out"); setTimeout(() => el.remove(), 380); }
async function onboarded() {
  if (SAMPLE) return !qs.has("onboarding");
  if (store.get("onboarded", false)) return true;
  if (!inTg || !can("6.9")) return false;
  return new Promise((r) => { safely(() => tg.CloudStorage.getItem("onboarded", (err, v) => r(!err && v === "1"))); setTimeout(() => r(false), 800); });
}
function markOnboarded() { store.set("onboarded", true); if (inTg && can("6.9")) safely(() => tg.CloudStorage.setItem("onboarded", "1")); }
function showOnboarding() {
  const look = L.attention({ coins: state.data.coins, todayIds: state.data.today, calls: state.data.calls ?? [], now: now(), priceOf, max: 2 });
  const sample = look.map((a) => [coinOf(a.id), a]).filter(([c]) => c);
  const v1 = `<div class="ob-mark"><img src="logo.jpg" alt=""></div>`;
  const v2 = sample.length ? `<div class="list">${sample.map(([c, a]) => `<div class="row static">${logoHtml(c)}<span class="row-main"><span class="sym">$${esc(c.symbol)}</span><span class="meta">${esc(a.reason)}</span></span></div>`).join("")}</div>` : `<p class="none center">Calls show up here as Trackback makes them.</p>`;
  const r = L.RECORD[0];
  const v3 = `<article class="study flat"><div class="study-head"><h2>${esc(r.title)}</h2><span class="verdict v-${r.tone}">${esc(r.verdict)}</span></div><p class="limits">${esc(r.period)}, ${esc(r.sample)}. ${esc(r.limits)}</p></article>`;
  const pages = [
    ["You've already scanned the gem you're looking for.", `Trackback remembers every coin ${name()} scans, and keeps watching each one for 30 days.`, v1],
    ["The chat moves on. Trackback keeps watching.", "When an old scan comes back to life, it's on Today with the reason why.", v2],
    ["Every call, with its record.", "Dated research, the sample behind it, and its limits. No hype.", v3],
  ];
  const el = document.createElement("div");
  el.className = "onboard"; el.setAttribute("role", "dialog"); el.setAttribute("aria-label", "Welcome to Trackback");
  el.innerHTML = `<div class="onboard-top"><button class="text-btn" id="ob-skip">Skip</button></div><div class="pager" id="ob-pager"><div class="pages" id="ob-pages">${pages.map(([h, p, v], i) => `<section class="page${i === 0 ? " on" : ""}" aria-label="${i + 1} of 3" ${i ? 'aria-hidden="true"' : ""}><div class="page-visual vis">${v}</div><h1>${esc(h)}</h1><p>${esc(p)}</p></section>`).join("")}</div></div><div class="dots">${pages.map((_, i) => `<button data-dot="${i}" aria-label="Page ${i + 1} of 3" aria-current="${i === 0 ? "step" : "false"}"><i></i></button>`).join("")}</div><div class="onboard-foot"><button class="btn btn-primary press" id="ob-next">Continue</button></div>`;
  let i = 0, startX = 0, dx = 0, dragging = false;
  const pagesEl = $("#ob-pages", el), W = () => $("#ob-pager", el).clientWidth;
  const show = (n) => { i = Math.max(0, Math.min(2, n)); pagesEl.classList.remove("drag"); pagesEl.style.translate = `${-i * W()}px 0`; $$(".page", el).forEach((p, k) => { p.classList.toggle("on", k === i); p.setAttribute("aria-hidden", String(k !== i)); }); $$("[data-dot]", el).forEach((b, k) => b.setAttribute("aria-current", k === i ? "step" : "false")); $("#ob-next", el).textContent = i === 2 ? `Open ${name()}` : "Continue"; };
  const done = () => { markOnboarded(); haptic.ok(); closeModal({ restoreFocus: false }); };
  el.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; e.stopPropagation(); if (b.id === "ob-skip") return done(); if (b.id === "ob-next") { if (i === 2) return done(); haptic.pick(); return show(i + 1); } if (b.dataset.dot != null) { haptic.pick(); show(Number(b.dataset.dot)); } });
  const pager = $("#ob-pager", el);
  pager.addEventListener("pointerdown", (e) => { dragging = true; startX = e.clientX; dx = 0; pagesEl.classList.add("drag"); safely(() => pager.setPointerCapture(e.pointerId)); });
  pager.addEventListener("pointermove", (e) => { if (!dragging) return; dx = e.clientX - startX; if ((i === 0 && dx > 0) || (i === 2 && dx < 0)) dx *= 0.32; pagesEl.style.translate = `${-i * W() + dx}px 0`; });
  const end = () => { if (!dragging) return; dragging = false; const n = dx < -60 ? i + 1 : dx > 60 ? i - 1 : i; if (n !== i) haptic.pick(); show(n); };
  pager.addEventListener("pointerup", end); pager.addEventListener("pointercancel", end);
  el.addEventListener("keydown", (e) => { if (e.key === "ArrowRight") show(i + 1); if (e.key === "ArrowLeft") show(i - 1); });
  openModal(el, { onClose: () => {}, focus: () => $("#ob-next", el) });
}
function showProblem(status) {
  const copy = {
    tg: ["Open Trackback from Telegram", "This app opens from the Open Trackback button in your chat with @Track_backbot."],
    api: ["Trackback isn't reachable", "The link is missing its server. Close the app and open it again from the bot."],
    none: ["No groups yet", "You're not in a group Trackback watches. Add @Track_backbot to your group, or ask its admin to. The chat moves on; Trackback keeps watching."],
    401: ["Your sign-in has expired", "Telegram's sign-in for this app has run out. Close the app and open it again from the bot."],
    403: ["Not in that group", "Trackback only shows a group's coins to its members."],
    fixture: ["Sample data not found", "Check the name after ?fixture= in the address."],
  }[status] ?? ["Couldn't reach Trackback", "Check your connection, then try again."];
  $("#view").innerHTML = `<div class="empty-state problem"><img src="logo.jpg" alt="" class="problem-logo"><h1 class="small-h">${esc(copy[0])}</h1><p>${esc(copy[1])}</p>${["tg", "none", "api", 401, "fixture"].includes(status) ? "" : `<button class="btn btn-quiet press" id="retry">Try again</button>`}</div>`;
  $("#tabs").classList.add("hidden");
  $("#search-btn").hidden = true;
  $("#nav-left").innerHTML = "";
  $("#retry")?.addEventListener("click", () => location.reload());
}

// ── Telegram's look and frame ─────────────────────────────────────────────
function applyScheme() {
  const scheme = inTg ? (tg.colorScheme === "light" ? "light" : "dark") : qs.get("theme") === "light" || (!qs.get("theme") && matchMedia("(prefers-color-scheme: light)").matches) ? "light" : "dark";
  document.documentElement.dataset.scheme = scheme;
  const bg = scheme === "light" ? "#f4f4f6" : "#000000";
  $('meta[name="theme-color"]')?.setAttribute("content", bg);
  if (!inTg) return;
  if (can("6.9")) { safely(() => tg.setHeaderColor(bg)); safely(() => tg.setBackgroundColor(bg)); }
  else if (can("6.1")) { safely(() => tg.setHeaderColor("bg_color")); safely(() => tg.setBackgroundColor("bg_color")); }
  if (can("7.10")) safely(() => tg.setBottomBarColor(bg));
}
/** Telegram's own insets (full-screen mode, its header buttons) on top of the device's. */
function applyInsets() {
  const s = can("8.0") ? tg?.safeAreaInset : null, cs = can("8.0") ? tg?.contentSafeAreaInset : null, r = document.documentElement.style;
  r.setProperty("--tg-top", `${(s?.top ?? 0) + (cs?.top ?? 0)}px`);
  r.setProperty("--tg-bottom", `${(s?.bottom ?? 0) + (cs?.bottom ?? 0)}px`);
}
function initTelegram() {
  if (!tg) { applyScheme(); return; }
  safely(() => tg.ready());
  safely(() => tg.expand());
  if (can("7.7")) safely(() => tg.disableVerticalSwipes());
  applyScheme(); applyInsets();
  // Telegram's SDK swallows errors thrown inside its callbacks; these say so instead of failing silently.
  const report = (name, fn) => (...args) => { try { fn(...args); } catch (err) { console.error(`telegram ${name}:`, err); } };
  safely(() => tg.onEvent("themeChanged", report("theme", () => { applyScheme(); if (!state.scrubbing) drawChart(); })));
  if (can("8.0")) { safely(() => tg.onEvent("safeAreaChanged", report("safe area", applyInsets))); safely(() => tg.onEvent("contentSafeAreaChanged", report("safe area", applyInsets))); safely(() => tg.onEvent("activated", report("activated", () => { refreshGroup(); refreshLive(); }))); }
  if (can("6.1")) safely(() => tg.BackButton.onClick(report("back", () => goBack())));
}

async function boot() {
  initTelegram();
  shell();
  const splash = showSplash(), started = performance.now();
  try {
    if (SAMPLE) {
      const { loadScenario, createMock } = await import("./mock.js?v=8");
      mock = createMock(await loadScenario(SAMPLE));
      clock = L.makeClock(mock.now);
    } else {
      if (!inTg) throw Object.assign(new Error("outside telegram"), { status: "tg" });
      if (!API) throw Object.assign(new Error("no api"), { status: "api" });
    }
    const me = await api("/api/me");
    state.groups = me.groups ?? [];
    if (!state.groups.length) throw Object.assign(new Error("no groups"), { status: "none" });
    const saved = store.get("group", null), want = qs.get("group");
    let id = state.groups.find((g) => String(g.id) === String(want ?? saved))?.id;
    if (id == null && state.groups.length > 1) {
      // First open: the group with the most coins scanned today, not just the first one listed.
      const all = await Promise.all(state.groups.map((g) => api(`/api/group?id=${encodeURIComponent(g.id)}`).then((d) => (String(d?.group?.id) === String(g.id) ? { g, d } : null), () => null)));
      const best = all.filter(Boolean).sort((a, b) => b.d.today.length - a.d.today.length || b.d.coins.length - a.d.coins.length)[0];
      if (best) { state.groupId = best.g.id; setData(best.d); store.set("group", best.g.id); }
    }
    if (!state.data) {
      state.groupId = id ?? state.groups[0].id;
      const r = await loader.load(state.groupId);
      if (r.stale) return;
      setData(r.data);
    }
    await new Promise((res) => setTimeout(res, Math.max(0, 600 - (performance.now() - started))));
    state.booted = true;
    render();
    hideSplash(splash);
    if (!(await onboarded())) showOnboarding();
    refreshLive(); checkPaid();
    groupTimer = setTimeout(refreshGroup, 60_000);
    setInterval(() => { if (!document.hidden) patch(); }, 15_000); // "Live" turns to "2 min ago" on its own
  } catch (err) {
    hideSplash(splash);
    showProblem(err.status ?? (String(err.message).includes("fixture") ? "fixture" : undefined));
  }
}

// Exposed for the end-to-end checks in tools/e2e.mjs, in sample mode only.
if (SAMPLE) window.__trackback = { state, now, patch, refreshGroup, refreshLive, switchGroup, render, advance: (ms) => clock.advance(ms) };
boot();
