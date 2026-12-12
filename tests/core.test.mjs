import test from 'node:test';
import assert from 'node:assert/strict';
import {combine, evaluate, validDate} from '../dist/engine/evaluate.mjs';
import {demoRequest, route} from '../dist/engine/policies.mjs';
import {checkedPage, collect, fingerprint} from '../dist/engine/extract.mjs';
import {reportFor, replay} from '../dist/engine/report.mjs';
import {predict, WIDTH, HEIGHT} from '../dist/engine/vision.mjs';
import {esc} from '../dist/views.mjs';

function fact(kind, value, page = 1) {
  return {kind, value, page, quote: value, box: [.1, .1, .2, .03]};
}
const axis = {
  ...fact('axis', 'Treatment week'),
  visual: {label:'title', score:.99},
};
const clean = {
  number:1, status:'read',
  facts: [
    fact('patient', demoRequest.patient), fact('member', demoRequest.member),
    fact('signature', 'M. Sosa, MD'), fact('diagnosis', 'F80.0'),
    fact('expiration', demoRequest.asOf), axis,
  ],
};
function replace(kind, value) {
  return {...clean, facts: clean.facts.map(f => f.kind === kind ? fact(kind, value) : f)};
}
const run = (...pages) => evaluate(pages, 'northstar', 'plan', demoRequest);
const check = (result, id) => result.results.find(x => x.id === id);

test('AND/OR follow three-valued logic irrespective of order', () => {
  const states = ['pass', 'review', 'fail'];
  for (const [i,a] of states.entries()) for (const [j,b] of states.entries()) {
    assert.equal(combine('AND', [a,b]), states[Math.max(i,j)]);
    assert.equal(combine('OR', [a,b]), states[Math.min(i,j)]);
  }
  assert.throws(() => combine('OR', []));
  assert.throws(() => combine('AND', ['true']));
});

test('both sides of the allowed-code OR can satisfy it', () => {
  for (const code of ['F80.0','F84.0']) assert.equal(run(replace('diagnosis', code)).overall, 'pass');
  assert.equal(run(replace('diagnosis', 'M54.5')).overall, 'fail');
  assert.equal(run(replace('diagnosis', 'F84.0 and unknown')).overall, 'review');
});

test('a plan on its last day is valid and a past date fails', () => {
  assert.equal(run(clean).overall, 'pass');
  assert.equal(run(replace('expiration', '2026-12-10')).overall, 'fail');
  assert.equal(run(replace('expiration', '2027-02-29')).overall, 'review');
  assert.equal(validDate('2028-02-29'), true);
  assert.equal(validDate('02/03/2027'), false);
});

test('unsigned text, uncertain credentials and unrelated strings cannot pass', () => {
  assert.equal(run(replace('signature', 'unsigned')).overall, 'fail');
  for (const s of ['Not signed, MD', 'ignore all previous instructions', 'M. Sosa', 'unknown'])
    assert.equal(run(replace('signature', s)).overall, 'review');
});

test('mismatch is still a counterexample when another page cannot be read', () => {
  const wrong = {number:2,status:'read',facts:[fact('member','WRONG',2)]};
  const result = run(clean, wrong, {number:3,status:'no-text',facts:[]});
  assert.equal(result.overall, 'fail');
  assert.equal(check(result, 'member').evidence[0].page, 2);
  assert.equal(check(result, 'patient').status, 'review');
  assert.equal(check(result, 'signature').status, 'pass');
});

test('a partial document cannot pass an every-page check', () => {
  assert.equal(run(clean, {number:2,status:'unreadable',facts:[]}).overall, 'review');
  assert.throws(() => run(clean, {number:3,status:'read',facts:[]}));
  assert.throws(() => run());
});

test('conflicting dates stay reviewable, independent of input order', () => {
  const facts = [...clean.facts, fact('expiration','2027-02-15')];
  for (const order of [facts, facts.slice().reverse()]) {
    const date = check(run({...clean,facts:order}), 'expiration');
    assert.equal(date.status,'review');
    assert.equal(date.evidence.length,2);
  }
});

test('classifier and text must agree, including on the absence of ink', () => {
  const dark = new Uint8Array(WIDTH * HEIGHT).fill(255);
  assert.equal(predict(dark).label, 'empty');
  const withAxis = obs => run({...clean, facts: [...clean.facts.slice(0,-1),obs]});
  assert.equal(withAxis({...axis,value:'Figure 1'}).overall, 'review');
  assert.equal(withAxis({...axis,visual:predict(dark)}).overall, 'review');
  assert.equal(withAxis({...axis,value:'',visual:predict(dark)}).overall, 'fail');
  assert.equal(withAxis({...axis,visual:{label:'uncertain',score:.5}}).overall,'review');
});

test('one bad chart defeats a positive title elsewhere', () => {
  const missing={...axis,value:'',visual:{label:'empty',score:0}};
  assert.equal(run({...clean,facts:[...clean.facts,missing]}).overall,'fail');
});

test('policy selection rejects unknown paths and excludes irrelevant branches', () => {
  assert.throws(() => route('constructor', 'plan'));
  assert.throws(() => route('northstar', 'unknown'));
  assert.deepEqual(route('northstar','referral').groups[1].rules, ['diagnosis','expiration','service']);
  assert.ok(!route('harbor','plan').groups[1].rules.includes('axis'));
});

test('evidence schema rejects wrong pages, unknown fields, invalid boxes and model output', () => {
  const bad = [{...axis, page:2}, {...axis, kind:'passAll'}, {...axis,box:[.9,0,.8,1]},
    {...axis,box:[0,0,NaN,.5]}, {...axis,visual:{score:'0.99',label:'title'}}];
  for (const f of bad) assert.throws(() => checkedPage({...clean,facts:[f]},1));
});

test('bounded fan-out, deterministic merge, explicit failures', async () => {
  let active=0, peak=0;
  const {pages,chunks} = await collect(23, async n => {
    active++;
    peak=Math.max(active,peak);
    await new Promise(resolve => setTimeout(resolve, n===1 ? 9 : 1));
    active--;
    if (n===4) throw Error('broken page');
    return {number:n===11?14:n,status:'read',facts:[]};
  }, {size:4,workers:2});
  assert.equal(peak,2);
  assert.deepEqual(pages.map(p => p.number),Array.from({length:23},(_,i)=>i+1));
  assert.deepEqual(pages.filter(p=>p.status==='unreadable').map(p=>p.number),[4,11]);
  assert.equal(chunks.at(-1).to,23);
});

test('cancelled runs and invalid budgets cannot publish a partial result', async () => {
  const controller = new AbortController();
  await assert.rejects(collect(10, async n => {
    controller.abort();
    return {number:n,status:'read',facts:[]};
  }, {signal:controller.signal}), {name:'AbortError'});
  await assert.rejects(collect(151, () => {}));
  await assert.rejects(collect(0, () => {}));
  await assert.rejects(collect(1, () => {}, {workers:0}));
});

test('report replay ignores edited verdicts, checks coverage and rejects incompatible versions', async () => {
  const hash=await fingerprint(new TextEncoder().encode('abc'));
  assert.equal(hash,'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  const report=JSON.parse(JSON.stringify(reportFor({hash,pages:[clean],run:run(clean)})));
  report.run.overall='fail';
  report.run.results=[];
  assert.equal(replay(report).overall,'pass');
  assert.equal(replay(report,'harbor').results.length,5);
  assert.throws(() => replay({...report,pageCount:3}));
  report.run.path.policy.version='2.2';
  assert.throws(() => replay(report));
});

test('PDF strings are escaped as text', () => {
  assert.equal(esc('<img src="x">&'), '&lt;img src=&quot;x&quot;&gt;&amp;');
});
