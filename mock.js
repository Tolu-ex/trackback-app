// Sample mode (?fixture=<name>): plays a scenario from fixtures/ in place of the app server and DexScreener.
// Loaded only in sample mode. It never reaches the network beyond the fixture file itself, so sample numbers can't mix
// with live ones, and the same scenario always plays the same way (fixed clock, fixed delays, prices that move by a rule).
const abortable = (ms, signal) => new Promise((resolve, reject) => {
  if (signal?.aborted) return reject(Object.assign(new Error("aborted"), { name: "AbortError" }));
  const t = setTimeout(resolve, ms);
  signal?.addEventListener?.("abort", () => { clearTimeout(t); reject(Object.assign(new Error("aborted"), { name: "AbortError" })); }, { once: true });
});
const fail = (status) => Object.assign(new Error(`sample ${status}`), { status });
const hash = (s) => [...String(s)].reduce((h, ch) => (h * 31 + ch.charCodeAt(0)) >>> 0, 7);

export async function loadScenario(name) {
  if (!/^[a-z0-9-]{1,40}$/.test(name)) throw fail("fixture");
  const r = await fetch(`fixtures/${name}.json`, { cache: "no-store" });
  if (!r.ok) throw fail("fixture");
  const s = await r.json();
  if (!s.sample) throw fail("fixture"); // only files marked as sample data
  return s;
}

export function createMock(s) {
  let liveRounds = 0;
  const coins = new Map();
  for (const g of Object.values(s.data ?? {})) for (const c of g.coins ?? []) coins.set(c.id, c);
  return {
    now: s.now,
    label: s.label ?? "Sample data",
    logos: s.logos ?? {},
    /** The app server's two routes, with each group's delay and failure from the scenario. */
    async api(path, signal) {
      const u = new URL(path, "https://sample.invalid");
      if (u.pathname === "/api/me") {
        await abortable(s.me?.delay ?? 60, signal);
        if (s.me?.status && s.me.status !== 200) throw fail(s.me.status);
        return { user: { id: 1, firstName: "Sample" }, groups: s.groups.map((g) => ({ ...g })), asOf: s.now };
      }
      if (u.pathname === "/api/group") {
        const id = u.searchParams.get("id");
        await abortable(s.delays?.[id] ?? 80, signal);
        if (s.failures?.[id]) throw fail(s.failures[id]);
        if (!s.data?.[id]) throw fail(404);
        return structuredClone(s.data[id]);
      }
      throw fail(404);
    },
    /** The one write: a group switch, accepted only from the sample group's admin, applied a moment later as the bot would. */
    async post(path, body) {
      const u = new URL(path, "https://sample.invalid");
      await abortable(250);
      if (u.pathname !== "/api/settings") throw fail(404);
      const g = s.groups.find((x) => String(x.id) === String(body?.group));
      const d = s.data?.[String(body?.group)];
      if (!g || !d) throw fail(404);
      if (!g.admin) throw fail(403);
      const row = d.settings?.find((x) => x.key === body.key);
      if (!row || typeof body.on !== "boolean") throw fail(400);
      setTimeout(() => { row.on = body.on; if (body.key === "quiet") d.quiet = body.on; d.settingsLog.push({ at: s.now, key: body.key, on: body.on, by: "Sample", byId: 1, via: "app" }); }, 600);
      return { queued: true };
    },
    /** Live quotes: each round moves prices by a fixed rule (so refreshes visibly tick), or fails as the scenario says. */
    async quotes(ids) {
      liveRounds += 1;
      await abortable(120);
      const mode = s.live?.mode ?? "ok";
      if (mode === "fail" || (mode === "failAfter" && liveRounds > (s.live.after ?? 1))) throw fail("live");
      const out = {};
      for (const id of ids) {
        const q = s.quotes?.[id];
        if (!q) continue;
        const nudge = 1 + (((hash(id) + liveRounds * 7) % 9) - 4) / 800;
        out[id] = { price: q.price * nudge, change24: q.change24 };
      }
      return out;
    },
    /** DexScreener's paid-profile record, from the sample coin itself. */
    async paid(id) {
      await abortable(40);
      const c = coins.get(id);
      if (!c) throw fail("paid");
      return { paid: Boolean(c.dexPaid), since: c.dexPaid?.since ?? null };
    },
  };
}
