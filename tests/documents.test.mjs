import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate} from '../dist/engine/evaluate.mjs';
import {demoRequest} from '../dist/engine/policies.mjs';
import {sample} from './pdf.mjs';

const check = (pages, type = 'plan', policy = 'northstar') =>
  evaluate(pages, policy, type, demoRequest);

test('actual PDF exposes exactly two independent findings with page locations', async () => {
  const {pages}=await sample('treatment-plan');
  const result=check(pages);
  const bad=result.results.filter(r=>r.status!=='pass');
  assert.deepEqual(bad.map(r=>[r.id,r.status,r.evidence[0].page]),
    [['member','fail',2],['axis','fail',1]]);
  const header=bad[0].evidence[0];
  assert.ok(header.box[1]<.16);
  assert.equal(header.value,'NS-482791');
  assert.equal(bad[1].evidence[0].visual.label,'empty');
});

test('policy substitution changes only the chart requirement, with no change to evidence', async () => {
  const {pages}=await sample('treatment-plan');
  const snapshot=structuredClone(pages);
  const before=check(pages), after=check(pages,'plan','harbor');
  assert.deepEqual(after.results,before.results.filter(r=>r.id!=='axis'));
  assert.deepEqual(pages,snapshot);
});

test('corrected PDF clears both findings and maintains the other checks', async () => {
  const {pages}=await sample('corrected-plan');
  assert.equal(check(pages).overall,'pass');
  assert.equal(pages[0].facts.find(f=>f.kind==='axis').visual.label,'title');
});

test('text alone would pass an invisible title, but rendered evidence prevents it', async () => {
  const {pages}=await sample('hidden-title');
  const result=check(pages);
  const axis=result.results.find(r=>r.id==='axis');
  assert.equal(axis.evidence[0].value,'Treatment week');
  assert.equal(axis.evidence[0].visual.label,'empty');
  assert.equal(result.overall,'review');
  assert.equal(check(pages,'plan','harbor').overall,'pass');
});

test('expired unsigned referral runs the service rule and skips chart validation', async () => {
  const {pages}=await sample('referral');
  const result=check(pages,'referral');
  assert.deepEqual(result.results.filter(r=>r.status==='fail').map(r=>r.id),['signature','expiration']);
  assert.equal(result.results.find(r=>r.id==='service').status,'pass');
  assert.ok(!result.results.find(r=>r.id==='axis'));
});

test('120 pages, one scan, evidence across chunks and invariant chunk boundaries', async () => {
  const {pages,chunks}=await sample('diagnostic-report');
  assert.equal(chunks.length,12);
  assert.equal(pages.length,120);
  assert.deepEqual(pages.filter(p=>p.status!=='read'),[{number:41,status:'no-text',facts:[]}]);
  const result=check(pages,'report');
  assert.equal(result.overall,'review');
  for (const [id,expected] of [['signature',[120]],['diagnosis',[41,4]],['expiration',[41,103]]]) {
    const rule=result.results.find(r=>r.id===id);
    assert.deepEqual(rule.evidence.map(e=>e.page),expected);
  }
  const serial=await sample('diagnostic-report',{workers:1,size:40});
  assert.deepEqual(serial.pages,pages);
  assert.deepEqual(check(serial.pages,'report'),result);
});
