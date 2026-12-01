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
  const bg = scheme === "light" ? "#ffffff" : "#000000";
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
/** One coin: its logo, ticker and one quiet line; on the right the group's number (× since scan) over its market cap. */
function coinRow(c, meta, attrs = null) {
  const x = sinceOf(c);
  return `<button class="row" ${attrs ?? `data-open="${esc(c.id)}"`} data-id="${esc(c.id)}">${logoHtml(c)}<span class="row-main"><span class="sym">$${esc(c.symbol)}</span><span class="meta">${esc(meta)}</span></span><span class="row-end"><span class="x ${x >= 1 ? "up" : "down"}" data-since="${esc(c.id)}">${multText(x)}</span><span class="mcap" data-mcap="${esc(c.id)}">${money(mcapOf(c))}</span></span></button>`;
}
/** A call's name for a one-line row: "at a sharp zigzag floor, hourly chart" is "sharp zigzag (1h)". */
const shortLabel = (l) => String(l).replace(/^(at (its|a) |back at its )/, "").replace(/zigzag floor/, "zigzag").replace(", hourly chart", " (1h)").replace(", 4-hour chart", " (4h)").replace(", daily chart", " (1d)");
/** Two figures, for a crowded line: $1.6M, $331K. */
const moneyShort = (n) => (!(n > 0) ? "—" : n >= 1e9 ? `$${(n / 1e9).toFixed(1)}B` : n >= 1e6 ? `$${(n / 1e6).toFixed(1)}M` : n >= 1e3 ? `$${Math.round(n / 1e3)}K` : `$${Math.round(n)}`);
const callsOf = (id) => (state.data?.calls ?? []).filter((k) => k.id === id);
function latestCall(id, section) {
  const now = state.data?.asOf ?? Date.now();
  return (state.data?.calls ?? []).find((k) => k.id === id && k.section === section && now - k.t <= 24 * H) ?? null;
}
// Worked out here, live, rather than taken from the bot's minute-old picture: "holding" moves with the price, and DEX paid
// is read from DexScreener's own order records (the bot only checks the coins its gem rules look at).
const RULES = {
  all: "Every coin the group scanned in the last 24 hours, biggest move first.",
  holding: "Over $100K traded in 24 hours and within 25% of its high since the scan.",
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
function sectionFact(sec, c) {
  if (sec === "all") return `${chainName(c.chain)}, scanned ${ageShort(c.scannedAt)} ago`;
  if (sec === "holding") return `${Math.min(100, Math.round((priceOf(c) / Math.max(c.peakPrice ?? 0, priceOf(c))) * 100))}% of its high, ${moneyShort(c.vol24)} traded`;
  if (sec === "paid") { const p = paidOf(c); return p?.since ? `Profile paid ${ago(p.since)}` : "Paid DexScreener profile"; }
  if (sec === "fomo") return `${c.fomo.holders} FOMO trader${c.fomo.holders === 1 ? "" : "s"} holding`;
  if (sec === "dev") return `@${c.dev.handle}`;
  const k = latestCall(c.id, sec);
  return k ? `${cap1(shortLabel(k.label))}, ${ageShort(k.t)} ago` : chainName(c.chain);
}

// ── Today ─────────────────────────────────────────────────────────────────
function viewToday() {
  const d = state.data, today = d.today.map((id) => state.byId.get(id)).filter(Boolean);
  const sections = liveSections(), name = esc(groupName(d.group.title));
  const counts = Object.fromEntries(d.sectionsInfo.map((s) => [s.id, (sections[s.id] ?? []).length]));
  const order = ["all", ...d.sectionsInfo.map((s) => s.id).sort((a, b) => Number(!counts[a]) - Number(!counts[b]))];
  const f = order.includes(state.filter) ? state.filter : "all";
  const chips = order.map((id) => { const n = id === "all" ? today.length : counts[id]; return `<button class="chip" data-filter="${id}" aria-pressed="${id === f}" data-empty="${!n}">${id === "all" ? "All" : esc(CHIP[id] ?? id)}<span>${n}</span></button>`; }).join("");
  const list = f === "all" ? [...today].sort((a, b) => (sinceOf(b) ?? 0) - (sinceOf(a) ?? 0)) : (sections[f] ?? []).map((id) => state.byId.get(id)).filter(Boolean);
  const SHOW = 12, open = state.open[f];
  const rows = (open ? list : list.slice(0, SHOW)).map((c) => coinRow(c, sectionFact(f, c))).join("");
  const more = list.length > SHOW ? `<button class="more" data-more="${esc(f)}" aria-expanded="${open ? "true" : "false"}">${open ? "Show fewer" : `Show all ${list.length}`}</button>` : "";
  const none = list.length ? "" : `<p class="none">${esc(f === "paid" && !state.paidChecked ? "Checking DexScreener…" : f === "all" ? "Nothing scanned in the last 24 hours. Paste a contract in the group and Trackback starts watching it." : EMPTY[f])}</p>`;
  const lead = `${today.length} coin${today.length === 1 ? "" : "s"} scanned in ${name} in the last 24 hours. <span data-updated>Updated ${ago(d.asOf)}.</span>`;
  const strip = today.filter((c) => sinceOf(c) > 0).length >= 2 ? `<div class="strip" data-strip role="group" aria-label="Today's coins, placed by their move since the scan"></div>` : "";
  return `<div class="title"><h1>Today</h1><p>${lead}</p></div>${strip}<div><div class="chips" role="group" aria-label="Show">${chips}</div><p class="rule">${esc(RULES[f] ?? "")}</p>${list.length ? `<div class="list-head"><span>Coin</span><span>Since scan</span></div>` : ""}<div class="list">${rows}</div>${more}${none}</div>`;
}
/** The day at a glance: every coin scanned today on one line, from its fall to its rise since the scan, logos stacked so none hides another. */
function drawStrip() {
  const host = $("[data-strip]");
  if (!host) return;
  const coins = state.data.today.map((id) => state.byId.get(id)).filter((c) => c && sinceOf(c) > 0);
  const W = host.clientWidth, HGT = 168, mid = 72, R = 13, GAP = 29;
  const lx = (x) => Math.log2(x);
  let lo = Math.min(-1, ...coins.map((c) => lx(sinceOf(c)))), hi = Math.max(1, ...coins.map((c) => lx(sinceOf(c))));
  lo = Math.max(lo, lx(0.1)); hi = Math.min(hi, lx(10));
  const pos = (x) => R + ((Math.min(Math.max(lx(x), lo), hi) - lo) / (hi - lo)) * (W - 2 * R);
  const placed = [], levels = [0, -29, 29, -56, 56];
  const order = [...coins].sort((a, b) => (mcapOf(b) ?? 0) - (mcapOf(a) ?? 0));
  for (const c of order) {
    const px = pos(sinceOf(c));
    const dy = levels.find((l) => placed.every((p) => Math.hypot(p.x - px, p.y - (mid + l)) >= GAP));
    if (dy === undefined) continue; // too crowded to show without hiding another: the list below has it
    placed.push({ c, x: px, y: mid + dy });
  }
  const best = placed.reduce((b, p) => (!b || sinceOf(p.c) > sinceOf(b.c) ? p : b), null);
  const ticks = [[0.1, "−90%"], [0.5, "−50%"], [1, "Scan"], [2, "×2"], [5, "×5"], [10, "×10"]].filter(([x]) => lx(x) >= lo - 0.01 && lx(x) <= hi + 0.01);
  host.style.height = `${HGT}px`;
  host.innerHTML = `<div class="strip-axis" style="top:${mid}px"></div><div class="strip-scan" style="left:${pos(1)}px;top:${mid - 62}px;bottom:${HGT - mid - 62}px"></div>${ticks.map(([x, t]) => `<span class="strip-tick" style="left:${pos(x)}px">${t}</span>`).join("")}${placed.map((p) => `<button class="bubble" data-open="${esc(p.c.id)}" data-logo="${esc(p.c.id)}" aria-label="$${esc(p.c.symbol)}, ${esc(multText(sinceOf(p.c)))} since scan" style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px;--ring:${sinceOf(p.c) >= 1 ? "var(--green)" : "var(--red)"}">${esc(String(p.c.symbol).slice(0, 2))}</button>`).join("")}${best && sinceOf(best.c) >= 1.5 ? `<span class="strip-label up" style="left:${Math.min(Math.max(best.x, 50), W - 50).toFixed(1)}px;top:${(best.y <= mid ? best.y - R - 20 : best.y + R + 5).toFixed(1)}px">$${esc(best.c.symbol)} ${esc(multText(sinceOf(best.c)))}</span>` : ""}`;
  for (const id of Object.keys(state.logos)) paintLogo(id);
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
  const chips = kinds.map(([id, label]) => `<button class="chip" data-kind="${id}" aria-pressed="${state.kind === id}">${label}<span>${id === "all" ? calls.length : calls.filter((k) => (id === "other" ? !k.section : k.section === id)).length}</span></button>`).join("");
  const body = groups.length ? groups.map((g) => `<div class="list-head"><span>${g.name}</span><span>Since the call</span></div><div class="list">${g.items.map((k) => {
    const c = state.byId.get(k.id); if (!c) return "";
    const r = k.price > 0 ? priceOf(c) / k.price - 1 : NaN;
    return `<button class="row" data-open="${esc(c.id)}" data-id="${esc(c.id)}">${logoHtml(c)}<span class="row-main"><span class="sym">$${esc(c.symbol)}</span><span class="meta">${esc(cap1(shortLabel(k.label)))}, ${esc(ago(k.t))}</span></span><span class="row-end"><span class="x ${r >= 0 ? "up" : "down"}" data-after="${esc(c.id)}" data-from="${k.price}">${changeText(r)}</span><span class="mcap">at ${money(k.mcap)}</span></span></button>`;
  }).join("")}</div>`).join("") : `<p class="none">${state.kind === "all" ? "No calls on the group's coins in the last 48 hours." : "None of this kind in the last 48 hours."}</p>`;
  return `<div class="title"><h1>Alerts</h1><p>Every call Trackback made on the group's coins in the last 48 hours, and how each has done since.</p></div><div><div class="chips" role="group" aria-label="Show">${chips}</div>${body}</div>`;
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
  return `<div class="meter"><div class="k">${esc(label)}</div><div class="meter-row"><div class="meter-track"><div class="meter-fill" style="width:${ours}%;background:var(--paper)"></div></div><span class="meter-val">${ours}%</span></div>${base == null ? "" : `<div class="meter-row"><div class="meter-track"><div class="meter-fill" style="width:${base}%;background:var(--dim)"></div></div><span class="meter-val fog" style="font-weight:500">${base}%</span></div>`}</div>`;
}
function viewRecord() {
  return `<div class="title"><h1>Track record</h1><p>How each kind of call has done, wins and losses, against coins like it over the same days. From Trackback's own research.</p></div><div><div class="legend"><span><i style="background:var(--paper)"></i>Trackback's call</span><span><i style="background:var(--dim)"></i>What it's compared with</span></div>${RECORD.map((r) => `<section class="rec"><div class="rec-head"><h2>${esc(r.title)}</h2><span class="${r.v}">${esc(r.verdict)}</span></div><p>${esc(r.sample)}</p>${r.rows.map(meterHtml).join("")}<p style="margin-top:14px">${esc(r.note)}</p></section>`).join("")}</div>`;
}

// ── Coin ──────────────────────────────────────────────────────────────────
function viewCoin(id) {
  const c = state.byId.get(id);
  if (!c) return `<div class="empty"><h2>Not tracked any more</h2><p>Trackback stopped watching this coin.</p></div>`;
  const x = sinceOf(c), peakX = c.scanPrice > 0 && c.peakPrice > 0 ? Math.max(c.peakPrice / c.scanPrice, x) : null;
  const l = live(c), ch = Number.isFinite(l?.change24) ? l.change24 / 100 : Number.isFinite(c.change24) ? c.change24 / 100 : NaN;
  const calls = callsOf(id);
  const callRows = [...calls.map((k) => {
    const r = k.price > 0 ? priceOf(c) / k.price - 1 : NaN;
    return `<div class="row static" style="--inset:16px"><span class="row-main"><span class="sym" style="font-weight:500">${esc(cap1(k.label))}</span><span class="meta">${esc(cap1(ago(k.t)))} at ${money(k.mcap)}</span></span><span class="row-end"><span class="x ${r >= 0 ? "up" : "down"}" data-after="${esc(c.id)}" data-from="${k.price}">${changeText(r)}</span></span></div>`;
  }), `<div class="row static" style="--inset:16px"><span class="row-main"><span class="sym" style="font-weight:500">Scanned in the group</span><span class="meta">${esc(cap1(ago(c.scannedAt)))} at ${money(c.scanMcap)}</span></span><span class="row-end"><span class="x ${x >= 1 ? "up" : "down"}" data-since="${esc(c.id)}">${multText(x)}</span></span></div>`].join("");
  const flags = c.audit?.flags ?? [];
  const details = [
    ["Dev", c.dev ? `@${c.dev.handle}` : "Not found yet", c.dev ? "" : "fog"],
    ...(c.dev ? [["How it was found", cap1(c.dev.how), "fog"]] : []),
    ["FOMO traders", c.fomo ? `${c.fomo.holders} holding $50 or more` : "Not checked", c.fomo ? "" : "fog"],
    ...(c.audit ? (flags.length ? flags.map((f) => ["Contract warning", f, "down"]) : [["Contract", "No warnings found", "up"]]) : [["Contract", "Not checked yet", "fog"]]),
    ["Liquidity", c.liq > 0 ? `${money(c.liq)}${mcapOf(c) > 0 ? `, ${c.liq / mcapOf(c) < 0.01 ? "under 1" : Math.round((c.liq / mcapOf(c)) * 100)}% of market cap` : ""}` : "—", ""],
    ...(c.audit?.top10 != null ? [["Top 10 holders", `${Math.round(c.audit.top10)}% of supply`, c.audit.top10 >= 30 ? "down" : ""]] : []),
    ["Traded, 24 hours", money(c.vol24), ""],
  ].map(([k, v, cls]) => `<div class="kv"><span class="k">${esc(k)}</span><span class="v ${cls}">${esc(v)}</span></div>`).join("");
  const named = c.name && c.name.toLowerCase() !== String(c.symbol).toLowerCase() ? `${c.name} on ` : "On ";
  const sub = `${named}${chainName(c.chain)}${c.launchedAt ? `, ${ageShort(c.launchedAt)} old` : ""}`;
  return `<div class="coin-id">${logoHtml(c, "logo big")}<div style="min-width:0"><h1>$${esc(c.symbol)}</h1><span class="meta">${esc(sub)}</span></div></div>
  <div class="coin-x"><div class="big ${x >= 1 ? "up" : "down"}" data-since="${esc(c.id)}">${multText(x)}</div><div class="sub">since the group scanned it ${esc(ago(c.scannedAt))}, at ${money(c.scanMcap)}</div></div>
  <div class="coin-facts" data-id="${esc(c.id)}"><span><b data-price-big="${esc(c.id)}">${money(mcapOf(c))}</b> <span class="fog">market cap</span></span><span><b data-change class="${ch >= 0 ? "up" : "down"}">${changeText(ch)}</b> <span class="fog">24 hours</span></span><span data-live class="fog">${l ? '<span class="live-dot" aria-hidden="true"></span>Live' : esc(`Updated ${ago(c.checkedAt ?? state.data.asOf)}`)}</span></div>
  <section class="chart-wrap" aria-label="Chart"><div class="chart-head"><span>${state.tf === "1h" ? "Hourly candles, market cap" : "4-hour candles, market cap"}</span><div class="seg" role="group" aria-label="Candle size"><button data-tf="1h" aria-pressed="${state.tf === "1h"}">1h</button><button data-tf="4h" aria-pressed="${state.tf === "4h"}">4h</button></div></div><div class="chart" data-chart="${esc(c.id)}" style="min-height:236px"></div><div class="chart-foot"><span>${peakX ? `Peak ${esc(multText(peakX))} since the scan` : ""}</span>${calls.length ? `<span><i class="diamond"></i>Trackback's calls</span>` : ""}</div></section>
  <h2 class="block-title">Trackback's calls</h2><div class="list">${callRows}</div>
  <h2 class="block-title">Details</h2><div>${details}</div>
  <div class="actions"><button class="btn btn-primary press" data-dex="${esc(c.id)}">DexScreener</button><button class="btn btn-plain press" data-copy="${esc(c.id)}">Copy contract</button></div>`;
}
/** The coin's candles, edge to edge in market cap, Trackback's calls marked under their candles and the scan as a line. */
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
  if (rows.length < 2) { host.innerHTML = `<p class="fog" style="margin:0;padding:96px 16px;text-align:center;font-size:15px">Not enough candles yet for a chart.</p>`; return; }
  const W = Math.max(280, Math.round(host.clientWidth)), HGT = 236, padL = 16, axis = 60, plotW = W - padL - axis, top = 12, ph = 160, vTop = 186, vH = 44;
  const lo = Math.min(...rows.map((r) => r[3])) * scale, hi = Math.max(...rows.map((r) => r[2])) * scale, pad = (hi - lo) * 0.08 || hi * 0.05;
  const y = (v) => top + ((hi + pad - v) / (hi - lo + 2 * pad)) * ph;
  const slot = plotW / rows.length, bw = Math.max(1, Math.round(slot * 0.62)), vmax = Math.max(...rows.map((r) => r[5] ?? 0)) || 1;
  const cx = (i) => Math.round(padL + slot * i + slot / 2) + 0.5;
  let up = "", down = "", wu = "", wd = "", vu = "", vd = "";
  rows.forEach((r, i) => {
    const o = r[1] * scale, cl = r[4] * scale, isUp = cl >= o, x0 = cx(i);
    const y1 = Math.min(y(o), y(cl)), bh = Math.max(1, Math.abs(y(cl) - y(o)));
    const body = `M${(x0 - bw / 2).toFixed(1)} ${y1.toFixed(1)}h${bw}v${bh.toFixed(1)}h${-bw}z`, wick = `M${x0} ${y(r[2] * scale).toFixed(1)}V${y(r[3] * scale).toFixed(1)}`;
    const vh = ((r[5] ?? 0) / vmax) * vH, vol = `M${(x0 - bw / 2).toFixed(1)} ${(vTop + vH - vh).toFixed(1)}h${bw}v${vh.toFixed(1)}h${-bw}z`;
    if (isUp) { up += body; wu += wick; vu += vol; } else { down += body; wd += wick; vd += vol; }
  });
  const ticks = [lo + (hi - lo) * 0.1, (lo + hi) / 2, hi - (hi - lo) * 0.1];
  const step = state.tf === "4h" ? 14400 : 3600, idx = (t) => rows.findIndex((r) => t / 1000 >= r[0] && t / 1000 < r[0] + step);
  const marks = callsOf(c.id).map((k) => { const i = idx(k.t); return i < 0 ? "" : `<path d="M${cx(i)} ${(y(rows[i][3] * scale) + 10).toFixed(1)}l4.5 4.5-4.5 4.5-4.5-4.5z" fill="var(--green)"/>`; }).join("");
  const si = idx(c.scannedAt);
  const scan = si >= 0 ? `<path d="M${cx(si)} ${top}V${top + ph}" stroke="var(--fog)" stroke-width="1" stroke-dasharray="2 3"/><text x="${cx(si) + 5}" y="${top + 10}" fill="var(--fog)" font-size="11">Scanned</text>` : "";
  const nowV = mcapOf(c), tag = money(nowV), tagW = tag.length * 6.6 + 14, tagY = Math.min(Math.max(y(nowV), top + 9), top + ph - 9);
  host.innerHTML = `<svg viewBox="0 0 ${W} ${HGT}" width="${W}" height="${HGT}" role="img" aria-label="$${esc(c.symbol)} market cap, ${state.tf === "1h" ? "hourly" : "4-hour"} candles">
    <path d="${ticks.map((t) => `M${padL} ${y(t).toFixed(1)}H${padL + plotW}`).join("")}" stroke="var(--line)" stroke-width="1"/>
    ${scan}
    <path d="${vu}" fill="var(--vol-up)"/><path d="${vd}" fill="var(--vol-down)"/>
    <path d="${wu}" stroke="var(--green)" stroke-width="1"/><path d="${wd}" stroke="var(--red)" stroke-width="1"/>
    <path d="${up}" fill="var(--green)"/><path d="${down}" fill="var(--red)"/>
    ${marks}
    ${ticks.map((t) => `<text x="${padL + plotW + 8}" y="${(y(t) + 4).toFixed(1)}" fill="var(--fog)" font-size="11">${esc(moneyShort(t))}</text>`).join("")}
    <rect x="${(W - tagW - 6).toFixed(1)}" y="${(tagY - 9).toFixed(1)}" width="${tagW.toFixed(1)}" height="18" rx="5" fill="var(--green-fill)"/>
    <text x="${(W - 6 - tagW / 2).toFixed(1)}" y="${(tagY + 4).toFixed(1)}" fill="var(--green-ink)" font-size="11" font-weight="600" text-anchor="middle">${esc(tag)}</text>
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
  addEventListener("resize", () => { drawChart(); drawStrip(); }, { passive: true });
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
  if (tg?.BackButton && tg?.initData) state.view === "coin" ? tg.BackButton.show() : tg.BackButton.hide();
  if (state.view === "coin") requestAnimationFrame(drawChart);
  if (state.view === "today") requestAnimationFrame(drawStrip);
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
  if (d.filter) { if (state.filter !== d.filter) { haptic.pick(); state.filter = d.filter; render({ quiet: true }); refreshLive(); } return; }
  if (d.more) { haptic.pick(); state.open[d.more] = !state.open[d.more]; render({ quiet: true }); refreshLive(); return; }
  if (d.kind) { if (state.kind !== d.kind) { haptic.pick(); state.kind = d.kind; render({ quiet: true }); refreshLive(); } return; }
  if (d.tf) { if (state.tf !== d.tf) { haptic.pick(); state.tf = d.tf; for (const b of $$("[data-tf]")) b.setAttribute("aria-pressed", String(b.dataset.tf === d.tf)); drawChart(); const head = $(".chart-head > span"); if (head) head.textContent = d.tf === "1h" ? "Hourly candles, market cap" : "4-hour candles, market cap"; } return; }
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
    body.innerHTML = `<div class="list-head"><span>${hits.length} in ${title}</span><span>Since scan</span></div><div class="list">${hits.map((c) => coinRow(c, `${chainName(c.chain)}${c.dev ? `, dev @${c.dev.handle}` : ""}`, `data-pick="${esc(c.id)}"`)).join("")}</div>`;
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
  const row = `<div class="row static"><span class="skel" style="width:40px;height:40px;border-radius:50%;flex:none"></span><span class="row-main"><span class="skel" style="width:42%;height:15px"></span><span class="skel" style="width:64%;height:11px;margin-top:8px"></span></span><span class="row-end"><span class="skel" style="width:52px;height:15px;margin-left:auto"></span><span class="skel" style="width:40px;height:11px;margin:8px 0 0 auto"></span></span></div>`;
  return `<div class="title"><span class="skel" style="width:140px;height:34px"></span><span class="skel" style="width:80%;height:13px;margin-top:12px"></span></div><div class="strip"></div><div class="list">${row.repeat(6)}</div>`;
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
