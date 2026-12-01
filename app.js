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
const multText = (x) => (!(x > 0) ? "—" : x >= 1 ? `×${x >= 100 ? Math.round(x) : x.toFixed(2)}` : `−${Math.round((1 - x) * 100)}%`);
const changeText = (r) => (!Number.isFinite(r) ? "—" : `${r >= 0 ? "+" : "−"}${Math.abs(r * 100) >= 100 ? Math.round(Math.abs(r * 100)) : Math.abs(r * 100).toFixed(1)}%`);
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
  firstPaint: true,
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
  const bg = scheme === "light" ? "#f2f2f7" : "#000000";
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
  for (const el of $$("[data-mcap]")) {
    const c = state.byId.get(el.dataset.mcap); if (!c) continue;
    const text = money(mcapOf(c));
    if (el.textContent !== text) { if (el.dataset.ticked && live(c)?.prev != null) flash(el, priceOf(c) >= live(c).prev); el.textContent = text; }
    if (live(c)) el.dataset.ticked = "1";
  }
  for (const el of $$("[data-since]")) {
    const c = state.byId.get(el.dataset.since); if (!c) continue;
    const x = sinceOf(c);
    el.firstChild.textContent = multText(x);
    el.classList.toggle("up", x >= 1); el.classList.toggle("down", x < 1);
  }
  for (const el of $$("[data-after]")) {
    const c = state.byId.get(el.dataset.after), from = Number(el.dataset.from); if (!c || !(from > 0)) continue;
    const r = priceOf(c) / from - 1;
    el.textContent = changeText(r);
    el.classList.toggle("up", r >= 0); el.classList.toggle("down", r < 0);
  }
  const big = $("[data-price-big]");
  if (big) {
    const c = state.byId.get(big.dataset.priceBig);
    const text = money(mcapOf(c));
    if (big.textContent !== text) { if (big.dataset.ticked && live(c)?.prev != null) flash(big, priceOf(c) >= live(c).prev); big.textContent = text; }
    if (live(c)) big.dataset.ticked = "1";
    const ch = $("[data-change]"); const l = live(c);
    if (ch && l && Number.isFinite(l.change24)) { ch.textContent = changeText(l.change24 / 100); ch.className = l.change24 >= 0 ? "up" : "down"; }
    const st = $("[data-live]"); if (st && l) st.innerHTML = `<span class="live-dot" aria-hidden="true"></span> Live`;
  }
}
function flash(el, up) {
  el.classList.remove("flash-up", "flash-down");
  void el.offsetWidth;
  el.classList.add(up ? "flash-up" : "flash-down");
  setTimeout(() => el.classList.remove("flash-up", "flash-down"), 650);
}
function tickLabels() {
  const el = $("[data-updated]");
  if (el && state.data) el.textContent = `Updated ${ago(state.data.asOf)}.`;
}

// ── Pieces ────────────────────────────────────────────────────────────────
function logoHtml(c, big = false) {
  const url = state.logos[c.id];
  return `<span class="logo${big ? " big" : ""}" data-logo="${esc(c.id)}" aria-hidden="true">${esc(String(c.symbol ?? "?").slice(0, 2))}${url ? `<img alt="" src="${esc(url)}" onload="this.classList.add('on')" onerror="this.remove()">` : ""}</span>`;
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
function coinRow(c, fact) {
  const x = sinceOf(c);
  return `<button class="row" data-open="${esc(c.id)}" data-id="${esc(c.id)}"><span class="row-in">${logoHtml(c)}<span class="row-main"><span class="row-top"><span class="sym">$${esc(c.symbol)}</span><span class="chain">${esc(chainShort(c.chain))}</span><span class="chain">${esc(ageShort(c.scannedAt))}</span></span><span class="fact">${esc(fact)}</span></span><span class="row-end"><span class="mcap" data-mcap="${esc(c.id)}">${money(mcapOf(c))}</span><span class="since ${x >= 1 ? "up" : "down"}" data-since="${esc(c.id)}">${multText(x)}<span class="muted" style="font-weight:400"> since scan</span></span></span></span></button>`;
}
/** A call's name for a one-line row: "at a sharp zigzag floor, hourly chart" is "sharp zigzag floor (1h)". */
const shortLabel = (l) => String(l).replace(/^(at (its|a) |back at its )/, "").replace(/zigzag floor/, "zigzag").replace(", hourly chart", " (1h)").replace(", 4-hour chart", " (4h)").replace(", daily chart", " (1d)");
/** Two figures, for a crowded line: $1.6M, $331K. */
const moneyShort = (n) => (!(n > 0) ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);
const callsOf = (id) =>(state.data?.calls ?? []).filter((k) => k.id === id);
function latestCall(id, section) {
  const now = state.data?.asOf ?? Date.now();
  return (state.data?.calls ?? []).find((k) => k.id === id && k.section === section && now - k.t <= 24 * H) ?? null;
}
// Worked out here, live, rather than taken from the bot's minute-old picture: "holding" moves with the price, and DEX paid
// is read from DexScreener's own order records (the bot only checks the coins its gem rules look at).
const RULES = {
  holding: "Scanned in the last 24 hours, over $100K traded in 24 hours, and within 25% of its high since the scan.",
  paid: "Scanned in the last 24 hours, with a paid DexScreener profile. A team spending money, not a sign it's safe.",
};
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
  let found = false;
  for (let i = 0; i < todo.length; i += 4) {
    await Promise.all(todo.slice(i, i + 4).map(async (c) => {
      try {
        const r = await fetch(`https://api.dexscreener.com/orders/v1/${encodeURIComponent(c.chain)}/${encodeURIComponent(c.id)}`, { cache: "no-store" });
        if (!r.ok) return;
        const j = await r.json();
        const o = (j?.orders ?? []).find((x) => x.type === "tokenProfile" && x.status === "approved");
        paidCache[c.id] = { paid: Boolean(o), since: o?.paymentTimestamp ?? null, at: now };
        if (o) found = true;
      } catch {}
    }));
  }
  const keys = Object.keys(paidCache);
  if (keys.length > 800) for (const k of keys.slice(0, keys.length - 800)) delete paidCache[k];
  store.set("paid", paidCache);
  state.paidChecked = true;
  if (state.view === "today") render({ quiet: true });
  else if (found) render({ quiet: true });
}
function sectionFact(sec, c) {
  if (sec === "holding") return `${Math.min(100, Math.round((priceOf(c) / Math.max(c.peakPrice ?? 0, priceOf(c))) * 100))}% of high, ${moneyShort(c.vol24)} vol`;
  if (sec === "paid") { const p = paidOf(c); return p?.since ? `Profile paid ${ago(p.since)}` : "Paid DexScreener profile"; }
  if (sec === "fomo") return `${c.fomo.holders} FOMO trader${c.fomo.holders === 1 ? "" : "s"} holding`;
  if (sec === "dev") return `@${c.dev.handle}: ${c.dev.how}`;
  const k = latestCall(c.id, sec);
  return k ? `${cap1(shortLabel(k.label))}, ${ageShort(k.t)} ago` : "";
}
function sparkPath(rows, w, h) {
  const closes = rows.map((r) => r[4]).filter((v) => v > 0);
  if (closes.length < 2) return "";
  const lo = Math.min(...closes), hi = Math.max(...closes), span = hi - lo || hi || 1;
  return closes.map((v, i) => `${i ? "L" : "M"}${((i / (closes.length - 1)) * w).toFixed(1)} ${(h - 2 - ((v - lo) / span) * (h - 4)).toFixed(1)}`).join("");
}

// ── Views ─────────────────────────────────────────────────────────────────
function viewToday() {
  const d = state.data, now = d.asOf;
  const today = d.today.map((id) => state.byId.get(id)).filter(Boolean);
  const title = esc(groupName(d.group.title));
  const lead = today.length
    ? `${today.length} coin${today.length === 1 ? "" : "s"} scanned in ${title} in the last 24 hours, sorted by what Trackback sees in each. <span data-updated>Updated ${ago(now)}.</span>`
    : `Nothing scanned in ${title} in the last 24 hours. <span data-updated>Updated ${ago(now)}.</span>`;
  const best = today.filter((c) => sinceOf(c) >= 1.5).sort((a, b) => sinceOf(b) - sinceOf(a))[0];
  const hero = best ? `<button class="hero press" data-open="${esc(best.id)}" data-id="${esc(best.id)}"><span class="hero-top">${logoHtml(best)}<span><span class="hero-kicker">Biggest move today</span><br><span class="hero-sym">$${esc(best.symbol)}</span></span></span><div class="hero-x up" data-since="${esc(best.id)}">${multText(sinceOf(best))}<span></span></div><div class="hero-sub">since the group scanned it at ${money(best.scanMcap)}. Now <span data-mcap="${esc(best.id)}">${money(mcapOf(best))}</span>.</div>${(d.candles[best.id] ?? []).length > 1 ? `<svg viewBox="0 0 320 64" preserveAspectRatio="none" aria-hidden="true"><path d="${sparkPath(d.candles[best.id].slice(-36), 320, 64)}" fill="none" stroke="var(--up)" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" vector-effect="non-scaling-stroke"/></svg>` : ""}</button>` : "";
  const SHOW = 3, sections = liveSections();
  // Sections with coins first; an empty one keeps its place below with one line on why, so the page never changes shape
  // without saying so.
  const infos = [...d.sectionsInfo].sort((a, b) => Number(!(sections[a.id] ?? []).length) - Number(!(sections[b.id] ?? []).length));
  const secs = infos.map((s) => {
    const list = (sections[s.id] ?? []).map((id) => state.byId.get(id)).filter(Boolean);
    const rule = RULES[s.id] ?? s.rule;
    if (!list.length) {
      const why = s.id === "paid" && !state.paidChecked ? "Checking DexScreener…" : EMPTY[s.id] ?? "None today.";
      return `<section aria-labelledby="sec-${esc(s.id)}"><div class="sec-head"><h2 id="sec-${esc(s.id)}">${esc(s.title)}<span>0</span></h2><p>${esc(rule)}</p></div><div class="group"><div class="row" style="cursor:default"><div class="row-in" style="min-height:52px"><span class="row-main muted" style="font-size:15px">${esc(why)}</span></div></div></div></section>`;
    }
    const open = state.open[s.id];
    const rows = (open ? list : list.slice(0, SHOW)).map((c) => coinRow(c, sectionFact(s.id, c))).join("");
    const more = list.length > SHOW ? `<button class="more" data-more="${esc(s.id)}" aria-expanded="${open ? "true" : "false"}">${open ? "Show fewer" : `Show all ${list.length}`}</button>` : "";
    return `<section aria-labelledby="sec-${esc(s.id)}"><div class="sec-head"><h2 id="sec-${esc(s.id)}">${esc(s.title)}<span>${list.length}</span></h2><p>${esc(rule)}</p></div><div class="group">${rows}${more}</div></section>`;
  }).join("");
  const empty = today.length || Object.values(sections).some((v) => v.length) ? "" : `<div class="empty"><h2>Quiet so far</h2><p>Coins land here as the group scans them. Paste a contract in the group chat and Trackback starts watching it.</p></div>`;
  return `<div class="large"><h1>Today</h1><p class="lead">${lead}</p></div>${hero}${empty || `<div class="sections">${secs}</div>`}`;
}

function viewAlerts() {
  const d = state.data, calls = d.calls ?? [];
  const kinds = [["all", "All"], ["lows", "Lows"], ["smart", "Smart"], ["gems", "Gems"], ["other", "Other"]];
  const keep = (k) => state.kind === "all" || (state.kind === "other" ? !k.section : k.section === state.kind);
  const list = calls.filter(keep);
  const dayOf = (t) => new Date(t).toDateString();
  const todayKey = new Date().toDateString(), yKey = new Date(Date.now() - 24 * H).toDateString();
  const groups = [];
  for (const k of list) {
    const key = dayOf(k.t), name = key === todayKey ? "Today" : key === yKey ? "Yesterday" : "Earlier";
    if (!groups.length || groups.at(-1).name !== name) groups.push({ name, items: [] });
    groups.at(-1).items.push(k);
  }
  const seg = `<div class="seg" role="group" aria-label="Show one kind">${kinds.map(([id, label]) => `<button data-kind="${id}" aria-pressed="${state.kind === id}">${label}</button>`).join("")}</div>`;
  const body = groups.length ? groups.map((g) => `<h2 class="list-title" style="margin-top:22px">${g.name}</h2><div class="group">${g.items.map((k) => {
    const c = state.byId.get(k.id); if (!c) return "";
    const r = k.price > 0 ? priceOf(c) / k.price - 1 : NaN;
    return `<button class="row" data-open="${esc(c.id)}" data-id="${esc(c.id)}"><span class="row-in">${logoHtml(c)}<span class="row-main"><span class="row-top" style="display:block;white-space:normal"><span style="font-weight:600">$${esc(c.symbol)}</span> <span style="font-size:15px">${esc(k.label)}</span></span><span class="fact">${esc(cap1(ago(k.t)))} at ${money(k.mcap)}</span></span><span class="row-end"><span class="mcap ${r >= 0 ? "up" : "down"}" data-after="${esc(c.id)}" data-from="${k.price}">${changeText(r)}</span><span class="since muted" style="font-weight:400">since</span></span></span></button>`;
  }).join("")}</div>`).join("") : `<div class="empty"><h2>No calls</h2><p>${state.kind === "all" ? "Trackback hasn't called any of the group's coins in the last 48 hours." : "None of this kind in the last 48 hours."}</p></div>`;
  return `<div class="large"><h1>Alerts</h1><p class="lead">Every call Trackback made on the group's coins in the last 48 hours, and how each has done since.</p></div>${seg}${body}`;
}

const RECORD = [
  { title: "Back at its range bottom, hourly", verdict: "Better than chance", v: "up", sample: "164 dips, 11–29 Oct, against coins of the same age and size", rows: [["Rose 50% before halving", 43, 27], ["Halved first", 29, 33]], note: "Better than chance, not proven yet." },
  { title: "Range bottom, 4-hour chart, $100–300K", verdict: "Better than chance", v: "up", sample: "Replayed on 2,046 coins, 19 Sep – 17 Oct", rows: [["Rose 50% before halving", 43, 32]], note: "Only at this size. Smaller and bigger coins did no better than any coin." },
  { title: "Dev found early, under $1M", verdict: "Promising", v: "accent", sample: "19 coins, 17–24 Oct, against coins without a dev found", rows: [["Rose 50% before halving", 42, 23], ["Halved first", 21, 48]], note: "A small sample. Devs found late, after a run, showed no edge." },
  { title: "Accumulating, with a dev found", verdict: "No edge yet", v: "muted", sample: "36 heads-ups to 30 Oct, against the same alert without a dev", rows: [["Reached 2× within 3 days", 19, 18], ["Halved within a day", 3, 11]], note: "No better at running, but far less likely to halve." },
  { title: "Holding after a run", verdict: "Not working", v: "down", sample: "607 coins, to 26 Oct", rows: [["Rose 50% before halving", 32, null], ["Halved first", 39, null]], note: "Lost money on paper in both halves of the test. Under review." },
];
function viewRecord() {
  const color = { up: "var(--up)", accent: "var(--accent)", muted: "var(--secondary)", down: "var(--down)" };
  return `<div class="large"><h1>Track record</h1><p class="lead">How each kind of call has done, wins and losses, against coins like it over the same days. From Trackback's own research.</p></div><div class="record">${RECORD.map((r) => `<section class="card"><div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px"><h2 style="line-height:1.3">${esc(r.title)}</h2><span style="flex:none;font-size:13px;font-weight:500;color:${color[r.v]}">${esc(r.verdict)}</span></div><p class="caps" style="margin:4px 0 0">${esc(r.sample)}</p>${r.rows.map(([label, ours, base]) => `<div class="meter"><div class="k">${esc(label)}</div><div class="meter-row"><div class="meter-track"><div class="meter-fill" style="width:${ours}%;background:var(--accent)"></div></div><span class="meter-val">${ours}%</span></div>${base == null ? "" : `<div class="meter-row"><div class="meter-track"><div class="meter-fill" style="width:${base}%;background:var(--thumb)"></div></div><span class="meter-val muted" style="font-weight:400">${base}%</span></div>`}</div>`).join("")}<p class="caps" style="margin:14px 0 0;line-height:1.45">${esc(r.note)}</p></section>`).join("")}</div><div class="legend"><span><i style="background:var(--accent)"></i>Trackback's call</span><span><i style="background:var(--thumb)"></i>What it's compared with</span></div>`;
}

function viewCoin(id) {
  const c = state.byId.get(id);
  if (!c) return `<div class="empty"><h2>Not tracked any more</h2><p>Trackback stopped watching this coin.</p></div>`;
  const x = sinceOf(c), peakX = c.scanPrice > 0 && c.peakPrice > 0 ? Math.max(c.peakPrice / c.scanPrice, x) : null;
  const lo = Math.min(x, 1), hi = Math.max(peakX ?? x, x, 1.0001), pos = (v) => ((v - lo) / (hi - lo)) * 100;
  const tone = x >= 1 ? "var(--up)" : "var(--down)";
  const l = live(c), ch = Number.isFinite(l?.change24) ? l.change24 / 100 : Number.isFinite(c.change24) ? c.change24 / 100 : NaN;
  const calls = callsOf(id);
  const callRows = [...calls.map((k) => {
    const r = k.price > 0 ? priceOf(c) / k.price - 1 : NaN;
    return `<div class="row" style="cursor:default"><div class="row-in"><div class="row-main"><div style="font-size:15px">${esc(cap1(k.label))}</div><span class="fact">${esc(cap1(ago(k.t)))} at ${money(k.mcap)}</span></div><span class="${r >= 0 ? "up" : "down"}" style="font-size:15px;font-weight:500" data-after="${esc(c.id)}" data-from="${k.price}">${changeText(r)}</span></div></div>`;
  }), `<div class="row" style="cursor:default"><div class="row-in"><div class="row-main"><div style="font-size:15px">Scanned in the group</div><span class="fact">${esc(cap1(ago(c.scannedAt)))} at ${money(c.scanMcap)}</span></div><span class="${x >= 1 ? "up" : "down"}" style="font-size:15px;font-weight:500" data-since="${esc(c.id)}">${multText(x)}<span></span></span></div></div>`].join("");
  const dev = c.dev ? `<div style="display:flex;align-items:center;justify-content:space-between;gap:12px"><span style="font-size:17px;font-weight:600;letter-spacing:-0.015em">@${esc(c.dev.handle)}</span><span class="up" style="display:flex;align-items:center;gap:5px;font-size:13px">${ICON.check}Found</span></div>${c.dev.followers ? `<div class="caps" style="margin-top:4px">${Number(c.dev.followers).toLocaleString("en-US")} followers on X</div>` : ""}<p style="margin:10px 0 0;font-size:15px;line-height:1.45">${esc(cap1(c.dev.how))}.</p>` : `<p class="muted" style="margin:0;font-size:15px">No dev found yet.</p>`;
  const fomo = c.fomo ? `<div class="trio"><div><div style="font-size:24px;font-weight:700;letter-spacing:-0.02em">${c.fomo.holders}</div><div class="k">holding it</div></div><div style="grid-column:span 2"><div style="font-size:15px;margin-top:4px">FOMO traders holding $50 or more</div><div class="k">checked ${esc(ago(c.fomo.at))}</div></div></div>` : `<p class="muted" style="margin:0;font-size:15px">Not checked for this coin.</p>`;
  const flags = c.audit?.flags ?? [];
  const contract = [
    ...(c.audit ? (flags.length ? flags.map((f) => ["Warning", f, "var(--down)"]) : [["Contract check", "No warnings found", "var(--up)"]]) : [["Contract check", "Not run yet", "var(--secondary)"]]),
    ["Liquidity", c.liq > 0 ? `${money(c.liq)}${mcapOf(c) > 0 ? `, ${Math.round((c.liq / mcapOf(c)) * 100)}% of mcap` : ""}` : "—", "var(--secondary)"],
    ...(c.audit?.top10 != null ? [["Top 10 holders", `${Math.round(c.audit.top10)}% of supply`, c.audit.top10 >= 30 ? "var(--down)" : "var(--secondary)"]] : []),
    ["Volume, 24 hours", money(c.vol24), "var(--secondary)"],
  ].map(([k, v, col]) => `<div class="kv"><span class="k">${esc(k)}</span><span class="v" style="color:${col}">${esc(v)}</span></div>`).join("");
  const named = c.name && c.name.toLowerCase() !== String(c.symbol).toLowerCase() ? `${c.name} on ` : "On ";
  const sub = esc(`${named}${chainName(c.chain)}${c.launchedAt ? `, ${ageShort(c.launchedAt)} old` : ""}`);
  return `<div class="coin-head">${logoHtml(c, true)}<div style="min-width:0"><h1>$${esc(c.symbol)}</h1><div class="coin-sub">${sub}</div></div></div>
  <div class="price-block" data-id="${esc(c.id)}"><div class="caps">Market cap</div><div class="price-big" data-price-big="${esc(c.id)}" style="margin-top:4px">${money(mcapOf(c))}</div><div class="price-line"><span data-change class="${ch >= 0 ? "up" : "down"}">${changeText(ch)}</span><span>today</span><span style="margin-left:8px">${esc(priceText(priceOf(c)))}</span><span data-live style="margin-left:auto">${l ? '<span class="live-dot" aria-hidden="true"></span> Live' : esc(`Updated ${ago(c.checkedAt ?? state.data.asOf)}`)}</span></div></div>
  <div class="coin-grid"><div class="cards">
    <section class="card chart"><div class="card-head"><h2>Chart</h2><div class="seg" role="group" aria-label="Candle size"><button data-tf="1h" aria-pressed="${state.tf === "1h"}">1h</button><button data-tf="4h" aria-pressed="${state.tf === "4h"}">4h</button></div></div><div data-chart="${esc(c.id)}" style="min-height:220px"></div><div class="chart-foot"><span>${state.tf === "1h" ? "Hourly candles, market cap" : "4-hour candles, market cap"}</span>${calls.length ? `<span><i class="diamond"></i>Trackback's calls</span>` : ""}</div></section>
    <section class="card"><div style="display:flex;align-items:baseline;justify-content:space-between"><h2>Since the group scanned it</h2><span style="font-size:17px;font-weight:600;color:${tone}" data-since="${esc(c.id)}">${multText(x)}<span></span></span></div>
      <div class="bar" aria-hidden="true"><div class="bar-fill" style="left:${Math.min(pos(1), pos(x)).toFixed(1)}%;width:${Math.abs(pos(x) - pos(1)).toFixed(1)}%;background:${tone}"></div><div class="bar-scan" style="left:${pos(1).toFixed(1)}%"></div><div class="bar-now" style="left:${pos(x).toFixed(1)}%;box-shadow:0 0 0 3px ${tone}"></div></div>
      <div class="trio"><div><div class="k">Scanned ${esc(ago(c.scannedAt))}</div><div class="v">${money(c.scanMcap)}</div></div><div style="text-align:center"><div class="k">Now</div><div class="v" data-mcap="${esc(c.id)}">${money(mcapOf(c))}</div></div><div style="text-align:right"><div class="k">Peak</div><div class="v">${peakX ? `${multText(peakX)}` : "—"}</div></div></div></section>
  </div><div class="cards">
    <section><h2 class="list-title">Trackback's calls, and what it did after</h2><div class="group">${callRows}</div></section>
    <section><h2 class="list-title">Dev</h2><div class="card">${dev}</div></section>
    <section><h2 class="list-title">FOMO traders</h2><div class="card">${fomo}</div></section>
    <section><h2 class="list-title">Contract and liquidity</h2><div class="group" style="padding-left:16px">${contract}</div></section>
    <div class="actions" style="margin-top:0"><button class="btn btn-primary press" data-dex="${esc(c.id)}">DexScreener</button><button class="btn btn-plain press" data-copy="${esc(c.id)}">Copy contract</button></div>
  </div></div>`;
}

/** The coin's candles as SVG, sized to its card: market cap, Trackback's calls marked under their candles. */
function drawChart() {
  const host = $("[data-chart]");
  if (!host) return;
  const c = state.byId.get(host.dataset.chart);
  let rows = (state.data.candles?.[c.id] ?? []).filter((r) => r[4] > 0);
  const scale = c.supply ?? (c.mcap && c.price ? c.mcap / c.price : 1);
  if (state.tf === "4h") {
    const out = new Map();
    for (const r of rows) { const k = Math.floor(r[0] / 14400) * 14400, b = out.get(k); if (!b) out.set(k, [k, r[1], r[2], r[3], r[4], r[5] ?? 0]); else { b[2] = Math.max(b[2], r[2]); b[3] = Math.min(b[3], r[3]); b[4] = r[4]; b[5] += r[5] ?? 0; } }
    rows = [...out.values()];
  } else rows = rows.slice(-48);
  if (rows.length < 2) { host.innerHTML = `<p class="muted" style="margin:0;padding:60px 0;text-align:center;font-size:15px">Not enough candles yet for a chart.</p>`; return; }
  const W = Math.max(260, Math.round(host.clientWidth)), Hh = 236, axis = 54, plotW = W - axis, top = 10, ph = 158, vTop = 182, vH = 44;
  const lo = Math.min(...rows.map((r) => r[3])) * scale, hi = Math.max(...rows.map((r) => r[2])) * scale, pad = (hi - lo) * 0.08 || hi * 0.05;
  const y = (v) => top + ((hi + pad - v) / (hi - lo + 2 * pad)) * ph;
  const slot = plotW / rows.length, bw = Math.max(1, Math.round(slot * 0.62)), vmax = Math.max(...rows.map((r) => r[5] ?? 0)) || 1;
  let up = "", down = "", wu = "", wd = "", vu = "", vd = "";
  rows.forEach((r, i) => {
    const cx = Math.round(slot * i + slot / 2) + 0.5, o = r[1] * scale, cl = r[4] * scale, isUp = cl >= o;
    const y1 = Math.min(y(o), y(cl)), bh = Math.max(1, Math.abs(y(cl) - y(o)));
    const body = `M${(cx - bw / 2).toFixed(1)} ${y1.toFixed(1)}h${bw}v${bh.toFixed(1)}h${-bw}z`, wick = `M${cx} ${y(r[2] * scale).toFixed(1)}V${y(r[3] * scale).toFixed(1)}`;
    const vh = ((r[5] ?? 0) / vmax) * vH, vol = `M${(cx - bw / 2).toFixed(1)} ${(vTop + vH - vh).toFixed(1)}h${bw}v${vh.toFixed(1)}h${-bw}z`;
    if (isUp) { up += body; wu += wick; vu += vol; } else { down += body; wd += wick; vd += vol; }
  });
  const ticks = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1];
  const step = state.tf === "4h" ? 14400 : 3600;
  const marks = callsOf(c.id).map((k) => { const i = rows.findIndex((r) => k.t / 1000 >= r[0] && k.t / 1000 < r[0] + step); return i < 0 ? "" : `<path d="M${Math.round(slot * i + slot / 2)} ${(y(rows[i][3] * scale) + 10).toFixed(1)}l4.5 4.5-4.5 4.5-4.5-4.5z" fill="var(--accent)"/>`; }).join("");
  const scanI = rows.findIndex((r) => c.scannedAt / 1000 >= r[0] && c.scannedAt / 1000 < r[0] + step);
  const scanLine = scanI >= 0 ? `<path d="M${Math.round(slot * scanI + slot / 2) + 0.5} ${top}V${top + ph}" stroke="var(--secondary)" stroke-width="1" stroke-dasharray="2 3"/><text x="${Math.round(slot * scanI + slot / 2) + 5}" y="${top + 11}" fill="var(--secondary)" font-size="11">Scanned</text>` : "";
  const nowV = mcapOf(c), tag = money(nowV), tagW = tag.length * 6.6 + 12;
  const tagY = Math.min(Math.max(y(nowV), top + 9), top + ph - 9);
  host.innerHTML = `<svg viewBox="0 0 ${W} ${Hh}" width="${W}" height="${Hh}" role="img" aria-label="$${esc(c.symbol)} market cap, ${state.tf === "1h" ? "hourly" : "4-hour"} candles">
    <path d="${ticks.map((t) => `M0 ${y(t).toFixed(1)}H${plotW}`).join("")}" stroke="var(--grid)" stroke-width="0.5"/>
    ${scanLine}
    <path d="${vu}" fill="var(--vol-up)"/><path d="${vd}" fill="var(--vol-down)"/>
    <path d="${wu}" stroke="var(--candle-up)" stroke-width="1"/><path d="${wd}" stroke="var(--candle-down)" stroke-width="1"/>
    <path d="${up}" fill="var(--candle-up)"/><path d="${down}" fill="var(--candle-down)"/>
    ${marks}
    ${ticks.map((t) => `<text x="${plotW + 8}" y="${(y(t) + 4).toFixed(1)}" fill="var(--secondary)" font-size="11">${esc(money(t))}</text>`).join("")}
    <rect x="${(W - tagW).toFixed(1)}" y="${(tagY - 9).toFixed(1)}" width="${tagW.toFixed(1)}" height="18" rx="5" fill="var(--accent-fill, var(--accent))"/>
    <text x="${(W - tagW / 2).toFixed(1)}" y="${(tagY + 4).toFixed(1)}" fill="var(--accent-ink)" font-size="11" font-weight="600" text-anchor="middle">${esc(tag)}</text>
  </svg>`;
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
  if (tg?.BackButton) state.view === "coin" ? tg.BackButton.show() : tg.BackButton.hide();
  if (state.view === "coin") requestAnimationFrame(drawChart);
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
  state.view = "coin"; state.coinId = id; state.tf = "1h";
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

function onClick(e) {
  const t = e.target.closest("button, a");
  if (!t) return;
  const d = t.dataset;
  if (d.tab) return go(d.tab);
  if (d.open) return openCoin(d.open);
  if (d.more) { haptic.pick(); state.open[d.more] = !state.open[d.more]; render({ quiet: true }); refreshLive(); return; }
  if (d.kind) { if (state.kind !== d.kind) { haptic.pick(); state.kind = d.kind; render({ quiet: true }); } return; }
  if (d.tf) { if (state.tf !== d.tf) { haptic.pick(); state.tf = d.tf; for (const b of $$("[data-tf]")) b.setAttribute("aria-pressed", String(b.dataset.tf === d.tf)); drawChart(); const foot = $(".chart-foot span"); if (foot) foot.textContent = d.tf === "1h" ? "Hourly candles, market cap" : "4-hour candles, market cap"; } return; }
  if (d.dex) { const c = state.byId.get(d.dex); const url = c?.url && /^https:\/\/dexscreener\.com\//.test(c.url) ? c.url : `https://dexscreener.com/${encodeURIComponent(c.chain)}/${encodeURIComponent(c.id)}`; haptic.tap(); tg?.openLink ? tg.openLink(url) : open(url, "_blank", "noopener"); return; }
  if (d.copy) { navigator.clipboard?.writeText(d.copy).then(() => { haptic.ok(); note("Contract copied"); }, () => note(d.copy)); return; }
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
  el.innerHTML = `<div class="search-bar"><label class="field"><span class="sr">Search coins</span>${ICON.search.replace('width="21" height="21"', 'width="17" height="17"').replace('stroke="currentColor"', 'stroke="var(--secondary)"')}<input type="search" id="q" placeholder="Ticker, name or contract" autocomplete="off" spellcheck="false" enterkeyhint="search"><button class="icon-btn" id="q-clear" aria-label="Clear" style="width:28px;height:28px;color:var(--secondary);display:none">${ICON.clear}</button></label><button class="text-btn" id="q-cancel">Cancel</button></div><div class="search-body" id="q-body"></div>`;
  document.body.append(el);
  requestAnimationFrame(() => el.classList.add("on"));
  tg?.BackButton?.show();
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
  const title = esc(state.data?.group?.title ?? "the group");
  if (!q) {
    const rec = state.recent.length ? `<div style="display:flex;align-items:baseline;justify-content:space-between;padding:8px 4px 10px"><h2 style="margin:0;font-size:20px;font-weight:600;letter-spacing:-0.02em">Recent</h2><button class="text-btn" id="recent-clear" style="font-size:15px;min-height:32px">Clear</button></div><div class="group">${state.recent.map((r) => `<button class="row" data-recent="${esc(r)}"><span class="row-in" style="min-height:48px;padding-top:0;padding-bottom:0"><span class="muted" style="display:flex">${ICON.clock}</span><span class="row-main" style="font-size:17px">${esc(r)}</span></span></button>`).join("")}</div>` : "";
    body.innerHTML = `${rec}<p class="caps" style="margin:${rec ? "18px" : "8px"} 4px 0;line-height:1.45">Search every coin ${title} tracks: by ticker, name, contract or dev.</p>`;
    return;
  }
  const looksLikeContract = /^0x[0-9a-f]{40}$/i.test(raw) || /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(raw);
  const hits = (state.data?.coins ?? []).filter((c) => String(c.symbol).toLowerCase().startsWith(q) || String(c.name ?? "").toLowerCase().startsWith(q) || (q.length >= 4 && c.id.toLowerCase().includes(q)) || (q.startsWith("@") && c.dev && `@${c.dev.handle}`.toLowerCase().startsWith(q))).slice(0, 40);
  if (hits.length) {
    body.innerHTML = `<h2 class="list-title" style="margin-top:8px">${hits.length} in ${title}</h2><div class="group">${hits.map((c) => coinRow(c, `${chainName(c.chain)}${c.dev ? `, dev @${c.dev.handle}` : ""}`).replace('data-open=', 'data-pick=')).join("")}</div>`;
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
  sheet.innerHTML = `<div class="grabber" aria-hidden="true"></div><h2>Your groups</h2><div class="group">${state.groups.map((g) => `<button class="row" data-group="${g.id}"><span class="row-in" style="min-height:52px;padding-top:0;padding-bottom:0"><span class="row-main" style="font-size:17px">${esc(g.title ?? "Group")}</span>${g.id === state.groupId ? `<span class="check">${ICON.check}</span>` : ""}</span></button>`).join("")}</div>`;
  document.body.append(scrim, sheet);
  requestAnimationFrame(() => { scrim.classList.add("on"); sheet.classList.add("on"); });
  tg?.BackButton?.show();
  scrim.addEventListener("click", closeSheet);
  sheet.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-group]"); if (!b) return;
    const id = Number(b.dataset.group);
    closeSheet();
    if (id === state.groupId) return;
    haptic.pick();
    const prev = state.groupId;
    state.groupId = id; state.view = "today"; scrollTo(0, 0);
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
  const row = `<div class="row" style="cursor:default"><div class="row-in"><span class="skel" style="width:38px;height:38px;border-radius:50%;flex:none"></span><div class="row-main"><span class="skel" style="width:46%;height:14px"></span><span class="skel" style="width:70%;height:11px;margin-top:8px"></span></div><div class="row-end"><span class="skel" style="width:54px;height:14px;margin-left:auto"></span><span class="skel" style="width:40px;height:11px;margin:8px 0 0 auto"></span></div></div></div>`;
  return `<div class="large"><span class="skel" style="width:140px;height:34px"></span><span class="skel" style="width:80%;height:13px;margin-top:12px"></span></div><div class="sections">${[0, 1].map(() => `<section><div class="sec-head"><span class="skel" style="width:52%;height:18px"></span></div><div class="group">${row.repeat(3)}</div></section>`).join("")}</div>`;
}

// ── Splash, onboarding, problems ──────────────────────────────────────────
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
  if (!tg?.CloudStorage?.getItem) return false;
  return new Promise((r) => { try { tg.CloudStorage.getItem("onboarded", (err, v) => r(!err && v === "1")); } catch { r(false); } setTimeout(() => r(false), 800); });
}
function markOnboarded() { store.set("onboarded", true); try { tg?.CloudStorage?.setItem?.("onboarded", "1"); } catch {} }
function showOnboarding() {
  const d = state.data, title = esc(groupName(d.group.title));
  const sample =(d.calls ?? []).slice(0, 3).map((k) => ({ k, c: state.byId.get(k.id) })).filter((x) => x.c);
  const visual1 = sample.length ? `<div class="group">${sample.map(({ k, c }) => `<div class="row" style="cursor:default"><div class="row-in">${logoHtml(c)}<div class="row-main"><div style="font-size:15px"><b>$${esc(c.symbol)}</b> ${esc(k.label)}</div><span class="fact">${esc(cap1(ago(k.t)))}</span></div></div></div>`).join("")}</div>` : `<div class="card" style="text-align:center;font-size:15px;color:var(--secondary)">Calls appear here as Trackback makes them.</div>`;
  const secCounts = d.sectionsInfo.map((s) => ({ s, n: (d.sections[s.id] ?? []).length })).filter((x) => x.n).slice(0, 4);
  const visual2 = secCounts.length ? `<div class="group">${secCounts.map(({ s, n }) => `<div class="row" style="cursor:default"><div class="row-in" style="min-height:52px"><div class="row-main" style="font-size:16px;font-weight:600;letter-spacing:-0.015em">${esc(s.title)}</div><span class="muted">${n}</span></div></div>`).join("")}</div>` : `<div class="card" style="text-align:center;font-size:15px;color:var(--secondary)">Today's coins, in sections.</div>`;
  const r = RECORD[0];
  const visual3 = `<div class="card"><div style="display:flex;align-items:baseline;justify-content:space-between;gap:12px"><h2 style="font-size:17px">${esc(r.title)}</h2><span class="up" style="flex:none;font-size:13px">${esc(r.verdict)}</span></div>${r.rows.map(([label, ours, base]) => `<div class="meter"><div class="k">${esc(label)}</div><div class="meter-row"><div class="meter-track"><div class="meter-fill" style="width:${ours}%;background:var(--accent)"></div></div><span class="meter-val">${ours}%</span></div><div class="meter-row"><div class="meter-track"><div class="meter-fill" style="width:${base}%;background:var(--thumb)"></div></div><span class="meter-val muted" style="font-weight:400">${base}%</span></div></div>`).join("")}</div>`;
  const pages = [
    ["Never miss a move", `Trackback watches every coin ${title} scans for 30 days, and tells the group when something happens.`, visual1],
    ["Today, sorted", "Every coin scanned today lands where it belongs: holding with volume, DEX paid, most FOMO holders, doxxed dev.", visual2],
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
    tg: ["Open Trackback from Telegram", "This app opens from the Open Trackback button in your chat with the bot."],
    api: ["Trackback isn't reachable", "The link is missing its server. Close the app and open it again from the bot."],
    none: ["No groups yet", "You're not in a group Trackback watches. Add the bot to your group, or ask its admin to."],
    401: ["Telegram couldn't confirm it's you", "Close the app and open it again from the bot."],
    403: ["Not in that group", "Trackback only shows a group's coins to its members."],
  }[status] ?? ["Couldn't reach Trackback", "Check your connection, then try again."];
  $("#view").innerHTML = `<div class="empty" style="padding-top:120px"><h2>${esc(copy[0])}</h2><p>${esc(copy[1])}</p>${["tg", "none"].includes(status) ? "" : `<button class="btn btn-plain press" id="retry" style="margin:22px auto 0;min-height:44px;font-size:15px;border-radius:22px">Try again</button>`}</div>`;
  $("#tabs").classList.add("hidden");
  $("#search-btn").style.visibility = "hidden";
  $("#retry")?.addEventListener("click", () => location.reload());
}

boot();
