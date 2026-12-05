// Trackback's logic without the page: numbers and time as people read them, where a price came from and how fresh it is,
// the data behind the charts, what each check really established, stable list order, and requests that can't overwrite
// each other. Pure functions only, so tests/lib.test.mjs can run them in Node.

export const H = 3_600_000;
export const MIN = 60_000;

// ── Time ──────────────────────────────────────────────────────────────────
/** The app's clock: real time, or a fixed moment in sample-data mode so every screen renders the same way twice. */
export function makeClock(fixed = null) {
  let offset = 0;
  return { now: () => (fixed == null ? Date.now() : fixed + offset), advance: (ms) => { offset += ms; }, fixed: fixed != null };
}
export const toMs = (t) => (t && t < 1e12 ? t * 1000 : t);
export function ago(t, now) {
  if (!t) return "at an unknown time";
  const s = Math.max(0, Math.round((now - toMs(t)) / 1000));
  if (s < 45) return "just now";
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h} hour${h === 1 ? "" : "s"} ago`;
  return `${Math.round(h / 24)} days ago`;
}
export function ageShort(t, now) {
  const h = (now - toMs(t)) / H;
  if (h < 1) return `${Math.max(1, Math.round(h * 60))}m`;
  return h < 48 ? `${Math.round(h)}h` : `${Math.round(h / 24)}d`;
}
/** A moment the way people say it: "Today 14:05", "Yesterday 09:10", "Mon 22:40", "12 Nov". */
export function clockText(t, now, locale = undefined) {
  t = toMs(t);
  const d = new Date(t), today = new Date(now), y = new Date(now - 24 * H);
  const hm = d.toLocaleTimeString(locale, { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === today.toDateString()) return `Today ${hm}`;
  if (d.toDateString() === y.toDateString()) return `Yesterday ${hm}`;
  if (now - t < 6 * 24 * H) return `${d.toLocaleDateString(locale, { weekday: "short" })} ${hm}`;
  return d.toLocaleDateString(locale, { day: "numeric", month: "short" });
}

// ── Numbers ───────────────────────────────────────────────────────────────
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export function money(n) {
  if (!(n > 0)) return "—";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(2)}B`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(2)}M`;
  if (n >= 1e5) return `$${Math.round(n / 1e3)}K`;
  if (n >= 1e3) return `$${(n / 1e3).toFixed(1)}K`;
  return `$${Math.round(n)}`;
}
export function moneyShort(n) {
  if (!(n > 0)) return "—";
  if (n >= 1e9) return `$${(n / 1e9).toFixed(1)}B`;
  if (n >= 1e8) return `$${Math.round(n / 1e6)}M`;
  if (n >= 1e6) return `$${(n / 1e6).toFixed(1)}M`;
  if (n >= 1e3) return `$${Math.round(n / 1e3)}K`;
  return `$${Math.round(n)}`;
}
const SUB = "₀₁₂₃₄₅₆₇₈₉";
/** A token price, readable at any size: $1.234, $0.004213, and below a ten-thousandth $0.0₅4613 (five zeros, then the digits). */
export function priceText(p) {
  if (!(p > 0)) return "—";
  if (p >= 1) return `$${p.toFixed(p >= 100 ? 2 : 4)}`;
  if (p >= 1e-4) return `$${p.toPrecision(4).replace(/0+$/, "").replace(/\.$/, "")}`;
  // Rounded, not cut: 0.000004613 is stored as 0.0000046129999…, and should still read …4613.
  let zeros = -Math.floor(Math.log10(p)) - 1, digits = Math.round(p * 10 ** (zeros + 4));
  if (digits >= 10000) { digits = Math.round(digits / 10); zeros -= 1; }
  const sub = String(zeros).split("").map((d) => SUB[Number(d)]).join("");
  return `$0.0${sub}${String(digits).replace(/0+$/, "") || "0"}`;
}
/** A move against a reference: +1.4%, −87%; from ×2 up, the multiple the group talks in. */
export function pct(r) {
  if (!Number.isFinite(r)) return "—";
  const a = Math.abs(r * 100);
  return `${r >= 0 ? "+" : "−"}${a < 10 ? a.toFixed(1) : Math.round(a)}%`;
}
export function moveText(x) {
  if (!(x > 0)) return "—";
  if (x >= 2) return `×${x >= 100 ? Math.round(x) : x >= 10 ? x.toFixed(1) : x.toFixed(2)}`;
  return pct(x - 1);
}
export const tone = (x) => (!(x > 0) ? "flat" : x >= 1 ? "up" : "down");
export const shortContract = (id) => (String(id).length > 14 ? `${String(id).slice(0, 6)}…${String(id).slice(-4)}` : String(id));
export const cap1 = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : s);
export const groupName = (t) => String(t ?? "").replace(/\s*\([^)]*\)\s*$/, "").trim() || "your group";
const CHAIN = { solana: "Solana", bsc: "BNB Chain", base: "Base", ethereum: "Ethereum", robinhood: "Robinhood", hyperevm: "HyperEVM", arbitrum: "Arbitrum", arc: "Arc", elysium: "Elysium" };
export const chainName = (c) => CHAIN[c] ?? cap1(String(c ?? ""));

// ── Market cap: what it is made of ────────────────────────────────────────
/** How a price becomes a market cap here, and how to say so. The bot records a market cap with each reading; the app
 *  scales it with the price (the supply that reading implies). Without one, the charts show price and say so. */
export function capBasis(c) {
  if (c.supply > 0) return { kind: "supply", scale: c.supply, label: "Market cap", note: "Price × the supply implied by the bot's last market-cap reading." };
  if (c.mcap > 0 && c.price > 0) return { kind: "implied", scale: c.mcap / c.price, label: "Market cap", note: "Scaled from the bot's last market-cap reading." };
  return { kind: "price", scale: 1, label: "Price", note: "No market cap on record for this coin, so its price is shown." };
}

// ── Quotes and freshness ──────────────────────────────────────────────────
/** The best price on hand and where it came from: a live quote, with the moment it was observed, or the bot's reading. */
export function quoteOf(c, live) {
  if (live?.price > 0 && live.at) return { price: live.price, at: live.at, source: "live" };
  if (c.price > 0) return { price: c.price, at: c.checkedAt ?? null, source: "bot" };
  return null;
}
/** How fresh a quote is, in words. "Live" only while the last refresh worked and the quote is under 90 seconds old. */
export function freshness(quote, now, { refreshOk = true } = {}) {
  if (!quote) return { state: "none", label: "No price yet" };
  const age = quote.at ? now - quote.at : Infinity;
  if (quote.source === "live" && refreshOk && age < 90_000) return { state: "live", label: "Live" };
  if (!Number.isFinite(age)) return { state: "stale", label: "Price time unknown" };
  const when = ago(quote.at, now);
  if (age < 10 * MIN) return { state: "recent", label: `Price ${when}` };
  return { state: "stale", label: `Last price ${when}` };
}

// ── Chart data ────────────────────────────────────────────────────────────
const validCandle = (r) => Array.isArray(r) && r[1] > 0 && r[2] > 0 && r[3] > 0 && r[4] > 0;
/** The coin's value through time, [[t, v]], for the line: each hourly close at the moment it was observed (the end of
 *  its hour, or the feed's time for the hour still running), the anchor moment exactly as it was (only when the history
 *  reaches back to it), and the quote at the moment it was observed. Never a quote stamped with "now". */
export function seriesOf({ candles = [], scale = 1, asOf, anchor = null, quote = null }) {
  const pts = candles.filter(validCandle).map((r) => [Math.min(toMs(r[0]) + H, asOf ?? Infinity), r[4] * scale]);
  pts.sort((a, b) => a[0] - b[0]);
  if (anchor?.[1] > 0 && (!pts.length || anchor[0] >= pts[0][0] - 2 * H)) pts.push([anchor[0], anchor[1] * scale]);
  if (quote?.price > 0 && quote.at && (!pts.length || quote.at > Math.max(...pts.map((p) => p[0])))) pts.push([quote.at, quote.price * scale]);
  pts.sort((a, b) => a[0] - b[0]);
  return pts;
}
/** Stretches longer than `gap` with no observation: drawn dotted, never as a straight walk. */
export function gapsOf(pts, gap = 3 * H) {
  const out = [];
  for (let i = 1; i < pts.length; i++) if (pts[i][0] - pts[i - 1][0] > gap) out.push([pts[i - 1][0], pts[i][0]]);
  return out;
}
/** The candles in view, exactly as recorded, in the chart's units. Hourly; past a day and a half, 4-hour candles built
 *  from the hourly ones. A candle whose period hadn't ended when the feed was written is marked `forming`. A live quote
 *  never changes a candle; the chart shows it separately. */
export function candleSet(raw, { from = -Infinity, scale = 1, asOf }) {
  let rows = raw.filter(validCandle).map((r) => ({ t: toMs(r[0]), o: r[1] * scale, h: r[2] * scale, l: r[3] * scale, c: r[4] * scale, n: 1 }))
    .filter((r) => r.t + H > from).sort((a, b) => a.t - b.t);
  let step = H;
  if (rows.length && (asOf ?? rows.at(-1).t) - Math.max(from, rows[0].t) > 36 * H) {
    step = 4 * H;
    const out = new Map();
    for (const r of rows) {
      const k = Math.floor(r.t / step) * step, b = out.get(k);
      if (!b) out.set(k, { t: k, o: r.o, h: r.h, l: r.l, c: r.c, n: 1 });
      else { b.h = Math.max(b.h, r.h); b.l = Math.min(b.l, r.l); b.c = r.c; b.n += 1; }
    }
    rows = [...out.values()];
  }
  for (const r of rows) r.forming = asOf != null && r.t + step > asOf;
  return { rows, step };
}
/** The highest value reached since `at`: the bot's own peak, any candle's high since, or the current quote. */
export function peakSince({ candles = [], at, scale = 1, peakPrice = 0, quotePrice = 0 }) {
  const wick = Math.max(0, ...candles.filter(validCandle).filter((r) => toMs(r[0]) + H > at).map((r) => r[2]));
  return Math.max(peakPrice || 0, wick, quotePrice || 0) * scale;
}

/** How the coin did after the group scanned it, from the recorded hourly candles: the close and the highest high at
 *  each horizon, as multiples of the scan price. A horizon that hasn't come yet is `pending`; one the recorded history
 *  doesn't cover is `missing`. Nothing is guessed. */
export function afterScan({ candles = [], at, price, asOf, horizons = [1, 6, 24, 72] }) {
  if (!(price > 0) || !at) return [];
  const rows = candles.filter(validCandle).map((r) => ({ t: toMs(r[0]), h: r[2], c: r[4] })).sort((a, b) => a.t - b.t);
  return horizons.map((hours) => {
    const end = at + hours * H;
    if (asOf != null && end > asOf) return { hours, pending: true };
    const span = rows.filter((r) => r.t + H > at && r.t < end);
    const reachesScan = rows.some((r) => r.t <= at && r.t + H > at) || (span.length && span[0].t - at < H);
    const last = span.at(-1);
    if (!span.length || !reachesScan || end - (last.t + H) > H) return { hours, missing: true };
    return { hours, close: last.c / price, peak: Math.max(...span.map((r) => r.h)) / price, at: Math.min(last.t + H, end) };
  });
}

// ── What each check established ───────────────────────────────────────────
// One vocabulary everywhere: found (a fact, neutral), clear (the check ran and flagged nothing), flag (it flagged
// something), none (checked, nothing there), unchecked (never ran), failed (ran and broke). A dev lead or a paid profile
// is a fact about the coin, not a sign it's safe, so neither is ever drawn as a pass.
export function devCheck(c, now) {
  if (c.dev) return { state: "found", value: `@${c.dev.handle}`, detail: c.dev.how ? cap1(c.dev.how) : "Found by Trackback's dev check", caution: "A lead to look into, not a safety check." };
  if (c.checks?.devAt) return { state: "none", value: "No trusted dev found", detail: `Searched ${ago(c.checks.devAt, now)}. Any candidate it saw didn't meet its rules.` };
  return { state: "unchecked", value: "Not checked yet", detail: "Trackback hasn't searched for this coin's dev." };
}
export function fomoCheck(c, now) {
  if (c.fomo?.holders > 0) return { state: "found", value: `${c.fomo.holders} holding`, detail: `FOMO traders with $50 or more in it, checked ${ago(c.fomo.at, now)}` };
  if (c.fomo?.holders === 0 || c.checks?.fomoAt) return { state: "none", value: "None holding", detail: `Checked ${ago(c.fomo?.at ?? c.checks.fomoAt, now)}` };
  return { state: "unchecked", value: "Not checked", detail: "Only checked for coins the smart-money rules look at." };
}
export function contractCheck(c, now) {
  if (c.checks?.auditFailedAt) return { state: "failed", value: "Check failed", detail: `The automated check couldn't finish (${ago(c.checks.auditFailedAt, now)}). Nothing is known either way.` };
  if (!c.audit) return { state: "unchecked", value: "Not checked yet", detail: "No automated contract check on record." };
  const flags = c.audit.flags ?? [];
  if (flags.length) return { state: "flag", value: `${flags.length} warning${flags.length === 1 ? "" : "s"}`, detail: flags.join(". "), flags };
  return { state: "clear", value: "Nothing flagged", detail: "The automated check found no warnings. It's not an audit." };
}
/** DEX profile: the bot's own record first, then what the phone learned from DexScreener (`client`). */
export function paidCheck(c, client, now) {
  const since = c.dexPaid?.since ?? (client?.paid ? client.since : null);
  if (c.dexPaid || client?.paid) return { state: "found", value: "Paid profile", detail: since ? `Paid ${ago(since, now)}` : "Paid DexScreener profile", caution: "A team spending money, not a sign it's safe." };
  if (client?.failed) return { state: "failed", value: "Couldn't check", detail: "DexScreener didn't answer. Try again later." };
  if (client && client.paid === false) return { state: "none", value: "No paid profile", detail: `Checked ${ago(client.at, now)}` };
  return { state: "unchecked", value: "Not checked", detail: "DexScreener's records haven't been read for this coin." };
}
export function holdersCheck(c) {
  const top10 = c.audit?.top10;
  if (top10 == null) return { state: "unchecked", value: "Not checked", detail: "" };
  const p = Math.round(top10 * 100);
  return { state: p >= 35 ? "flag" : "found", value: `${p}% of supply`, detail: "Held by the 10 largest wallets, pools left out." };
}

// ── Lists that hold still ─────────────────────────────────────────────────
/** Rows keep their places while someone is reading: the shown order stands, and what arrived or left waits until the
 *  person asks for it. */
export function holdOrder(shown, fresh) {
  const now = new Set(fresh), had = new Set(shown);
  return { order: shown.slice(), added: fresh.filter((id) => !had.has(id)), removed: shown.filter((id) => !now.has(id)) };
}

// ── Requests that can't overwrite each other ──────────────────────────────
/** Loads one group at a time. A newer request supersedes an older one, whose late answer is dropped; an answer for a
 *  different group than asked for is refused outright. */
export function createGroupLoader(fetchGroup) {
  let seq = 0, ctrl = null;
  return {
    async load(id) {
      const mine = ++seq;
      try { ctrl?.abort(); } catch {}
      ctrl = typeof AbortController === "function" ? new AbortController() : null;
      try {
        const data = await fetchGroup(id, ctrl?.signal);
        if (mine !== seq) return { stale: true };
        if (String(data?.group?.id) !== String(id)) throw Object.assign(new Error("answer for another group"), { status: "mismatch" });
        return { data };
      } catch (err) {
        if (mine !== seq || err?.name === "AbortError") return { stale: true };
        throw err;
      }
    },
    cancel() { seq++; try { ctrl?.abort(); } catch {} },
    get pending() { return seq; },
  };
}

// ── Calls ─────────────────────────────────────────────────────────────────
/** Why each kind of call can matter, in Trackback's own terms (the labels come from the bot's CALLS list). */
export const WHY = {
  "range-bottom": "Back at the bottom of a range it has held.",
  "zigzag-sharp": "At a floor it has bounced off sharply, on the hourly chart.",
  "zigzag-sharp-4h": "At a floor it has bounced off sharply, on the 4-hour chart.",
  "zigzag-sharp-1d": "At a floor it has bounced off sharply, on the daily chart.",
  "zigzag-4h": "At a floor it has bounced off before, on the 4-hour chart.",
  "zigzag-1d": "At a floor it has bounced off before, on the daily chart.",
  "wallet-cluster": "Wallets with a winning record bought.",
  "fomo-snipers": "Top FOMO traders bought.",
  "fomo-dip": "FOMO traders bought after a drop.",
  gem: "Passed Trackback's gem checks.",
  "first-pullback": "Its first pullback from its high.",
  "launch-base": "Holding the level it launched from.",
  "u-recovery": "Recovering after its dip.",
  revival: "Showing signs of life after going quiet.",
};
/** The three moves an alert can be read against, kept apart: since the alert, since the group's scan, and the last 24 hours. */
export function alertMoves(call, c, price, change24) {
  return {
    sinceAlert: call.price > 0 && price > 0 ? price / call.price : NaN,
    sinceScan: c.scanPrice > 0 && price > 0 ? price / c.scanPrice : NaN,
    change24: Number.isFinite(change24) ? change24 : NaN,
  };
}
/** A coin the group scanned long before Trackback's latest call on it: the case the app exists for. */
export const rediscovered = (c, call, days = 3) => Boolean(call) && toMs(call.t) - toMs(c.scannedAt) >= days * 24 * H;
/** A call's name for one line: "at a sharp zigzag floor, hourly chart" is "Sharp zigzag floor (1h)". */
export const shortLabel = (l) => cap1(String(l).replace(/^(at (its|a) |back at its )/, "").replace(", hourly chart", " (1h)").replace(", 4-hour chart", " (4h)").replace(", daily chart", " (1d)"));

/** What deserves a look first, and why. In order: a coin called again days after the group scanned it, a call in the
 *  last six hours on one of today's coins, one of today's coins holding near its high on real volume, a big move since
 *  the scan. One reason per coin, `max` at most. `priceOf(c)` is the best current price. */
export function attention({ coins, todayIds, calls, now, priceOf, max = 4 }) {
  const byId = new Map(coins.map((c) => [c.id, c])), today = new Set(todayIds), out = [], seen = new Set();
  const add = (c, kind, reason, rank) => { if (c && !seen.has(c.id)) { seen.add(c.id); out.push({ id: c.id, kind, reason, rank }); } };
  for (const k of calls) { const c = byId.get(k.id); if (c && now - toMs(k.t) <= 24 * H && rediscovered(c, k)) add(c, "rediscovered", `${shortLabel(k.label)}, ${ago(k.t, now)}. Scanned ${ago(c.scannedAt, now)}.`, 1); }
  for (const k of calls) { const c = byId.get(k.id); if (c && today.has(c.id) && now - toMs(k.t) <= 6 * H) add(c, "call", `${shortLabel(k.label)}, ${ago(k.t, now)}.`, 2); }
  for (const id of todayIds) {
    const c = byId.get(id), p = c && priceOf(c), peak = c && Math.max(c.peakPrice ?? 0, p ?? 0);
    if (c && c.vol24 >= 250_000 && p >= c.scanPrice && peak > 0 && p >= 0.75 * peak) add(c, "holding", `Near its high since the scan, ${moneyShort(c.vol24)} traded in 24 hours.`, 3);
  }
  const movers = todayIds.map((id) => byId.get(id)).filter((c) => c && c.scanPrice > 0 && priceOf(c) / c.scanPrice >= 2).sort((a, b) => priceOf(b) / b.scanPrice - priceOf(a) / a.scanPrice);
  for (const c of movers) add(c, "mover", `${moveText(priceOf(c) / c.scanPrice)} since the scan ${ago(c.scannedAt, now)}.`, 4);
  return out.sort((a, b) => a.rank - b.rank).slice(0, max);
}

// ── Research ──────────────────────────────────────────────────────────────
/** Trackback's own studies, as fixed summaries. Every figure is from the original research; nothing here is recalculated. */
export const RESEARCH = { span: "19 Sep – 30 Oct 2026", note: "Fixed summaries of Trackback's own studies. They are not recalculated as new coins come in." };
export const RECORD = [
  { title: "Back at its range bottom, hourly chart", verdict: "Better than chance", tone: "up", period: "11–29 Oct 2026", sample: "164 dips", baseline: "Coins of the same age and size", rows: [["Rose 50% before halving", 43, 27], ["Halved first", 29, 33]], limits: "Better than chance, not proven yet." },
  { title: "Range bottom on the 4-hour chart, $100–300K", verdict: "Better than chance", tone: "up", period: "19 Sep – 17 Oct 2026", sample: "Replayed on 2,046 coins", baseline: "Coins like it", rows: [["Rose 50% before halving", 43, 32]], limits: "Only at this size. Smaller and bigger coins did no better than any coin." },
  { title: "Dev found early, under $1M", verdict: "Promising", tone: "flat", period: "17–24 Oct 2026", sample: "19 coins", baseline: "Coins without a dev found", rows: [["Rose 50% before halving", 42, 23], ["Halved first", 21, 48]], limits: "A small sample. Devs found late, after a run, showed no edge." },
  { title: "Accumulating, with a dev found", verdict: "No edge yet", tone: "flat", period: "Up to 30 Oct 2026", sample: "36 heads-ups", baseline: "The same alert without a dev", rows: [["Reached 2× within 3 days", 19, 18], ["Halved within a day", 3, 11]], limits: "No better at running, but far less likely to halve." },
  { title: "Holding after a run", verdict: "Not working", tone: "down", period: "Up to 26 Oct 2026", sample: "607 coins", baseline: null, rows: [["Rose 50% before halving", 32, null], ["Halved first", 39, null]], limits: "Lost money on paper in both halves of the test. Under review." },
];
