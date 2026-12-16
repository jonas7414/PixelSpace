// Call installHomeProbe(page) before navigation in an isolated Playwright Space.
// Records only frame timing, node counts and client readiness. No note content.
export function observeHome() {
  const events = [];
  let last = "";
  let slot, dashboard, slotId = 0, dashboardId = 0;
  let first = null, loader;
  const progress = {first:null, nodes:0, missingFrames:0, duplicate:false};
  function sample() {
    const hosts = document.querySelectorAll(".sb-page-slot-page-top");
    const roots = document.querySelectorAll(".sb-page-slot-page-top .jkb-dashboard,.sb-page-slot-page-top .corgispace-dashboard");
    const count = document.querySelectorAll(".sb-page-slot-page-top .jfi").length;
    const ready = globalThis.client?.widgetReadyDispatched;
    if (hosts[0] && hosts[0] !== slot) { slot = hosts[0]; slotId++; }
    if (roots[0] && roots[0] !== dashboard) { dashboard = roots[0]; dashboardId++; }
    const now = Math.round(performance.now());
    const visible = Array.from(document.querySelectorAll(".psw-home-loading"))
      .filter(node => node.getClientRects().length > 0);
    if (visible.length > 1) progress.duplicate = true;
    if (visible.length && visible[0] !== loader) {
      loader = visible[0];
      progress.nodes++;
      progress.first ??= now;
    }
    if (progress.first !== null && first === null && !visible.length && !count) {
      progress.missingFrames++;
    }
    const state = [hosts.length, roots.length, count, slotId, dashboardId, typeof ready === "boolean" ? ready : null];
    const key = JSON.stringify(state);
    if (key !== last) {
      events.push([now, ...state]);
      last = key;
    }
    if (first === null && count > 0) first = now;
    if ((first !== null && now - first >= 3500) || now >= 60000) {
      globalThis.__psHomeProbe = {first, end: now, events, progress};
      return;
    }
    requestAnimationFrame(sample);
  }
  requestAnimationFrame(sample);
}

export async function installHomeProbe(page) {
  await page.addInitScript(observeHome);
}
export function summarizeHome({first, end, events, progress}) {
  const gaps = [];
  let missing = null, duplicate = false;
  for (const [at, , dashboards, indexes] of events) {
    if (first === null || at < first) continue;
    if (dashboards > 1 || indexes > 1) duplicate = true;
    if (indexes === 0 && missing === null) missing = at;
    if (indexes > 0 && missing !== null) {
      gaps.push(at - missing);
      missing = null;
    }
  }
  if (missing !== null) gaps.push(end - missing);
  const stable = !progress || (!progress.duplicate && progress.nodes <= 1 && !progress.missingFrames);
  return {first, gaps, duplicate, progress, pass: stable && first !== null && end-first >= 3500 && !duplicate && gaps.length === 0, events};
}
export async function readHomeProbe(page) {
  await page.waitForFunction(() => !!globalThis.__psHomeProbe, null, {timeout: 65000});
  return summarizeHome(await page.evaluate(() => globalThis.__psHomeProbe));
}
