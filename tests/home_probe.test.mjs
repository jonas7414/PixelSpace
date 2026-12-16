import {test} from "node:test";
import assert from "node:assert/strict";
import {observeHome, summarizeHome} from "./home_probe.mjs";

test("cold start, replacement inside the same slot, and gap measurement", () => {
  const slot = {}, firstRoot = {}, nextRoot = {};
  let now = 0, callback, root;
  const run = new Function("document", "globalThis", "performance", "requestAnimationFrame",
    "(" + observeHome.toString() + ")()");
  const env = {client: {widgetReadyDispatched:false}};
  const selectors = new Map([
    [".sb-page-slot-page-top", () => [slot]],
    [".sb-page-slot-page-top .jkb-dashboard,.sb-page-slot-page-top .corgispace-dashboard", () => root ? [root] : []],
    [".sb-page-slot-page-top .jfi", () => root ? [{}] : []],
  ]);
  run({querySelectorAll(selector) {
    assert.ok(selectors.has(selector), "Unexpected page-top selector: " + selector);
    return selectors.get(selector)();
  }}, env, {now: () => now}, cb => { callback = cb; });
  callback();
  env.client.widgetReadyDispatched=true;
  now=250; root=firstRoot; callback();
  now=400; root=null; callback();
  now=617; root=nextRoot; callback();
  now=3750; callback();
  const report=summarizeHome(env.__psHomeProbe);
  assert.equal(report.first,250);
  assert.deepEqual(report.gaps,[217]);
  assert.equal(report.pass,false);
  assert.equal(report.events.at(-1)[4],1);
  assert.equal(report.events.at(-1)[5],2);
});
test("stable, absent, duplicate and truncated runs", () => {
  const report={first:100,end:3600,events:[[100,1,1,1]]};
  assert.equal(summarizeHome(report).pass,true);
  assert.equal(summarizeHome({...report,first:null}).pass,false);
  assert.equal(summarizeHome({...report,end:1500}).pass,false);
  assert.equal(summarizeHome({...report,events:[[100,1,2,2]]}).pass,false);
  assert.equal(summarizeHome({...report,events:[[100,1,1,1],[200,1,0,0]]}).pass,false);
});
