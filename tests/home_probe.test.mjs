import {test} from "node:test";
import assert from "node:assert/strict";
import {observeHome, summarizeHome} from "./home_probe.mjs";

test("cold start, replacement inside the same slot, and gap measurement", () => {
  const slot = {}, firstRoot = {}, nextRoot = {};
  let now = 0, callback, root;
  const run = new Function("document", "globalThis", "performance", "requestAnimationFrame",
    "(" + observeHome.toString() + ")()");
  const env = {client: {widgetReadyDispatched:false}};
  const loading = {getClientRects: () => [{}]};
  const selectors = new Map([
    [".psw-home-loading", () => now < 250 ? [loading] : []],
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
  assert.deepEqual(report.progress,{first:0,nodes:1,missingFrames:0,duplicate:false});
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

test("warm start needs no progress, cold start must keep one row until handoff", () => {
  const data={first:1000,end:4500,events:[[1000,1,1,1]]};
  const progress={first:0,nodes:1,missingFrames:0,duplicate:false};
  for (const nodes of [0,1]) {
    assert.ok(summarizeHome({...data,progress:{...progress,nodes}}).pass);
  }
  for (const change of [{nodes:2},{missingFrames:1},{duplicate:true}]) {
    assert.equal(summarizeHome({...data,progress:{...progress,...change}}).pass,false);
  }
});
