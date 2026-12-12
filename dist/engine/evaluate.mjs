import { route } from './policies.mjs';

// Three-valued logic: uncertainty cannot pass a required check. A known
// counterexample suffices to fail an AND, even if another page is unreadable.
export function combine(op,states) {
  if (!states.length || states.some(s=>!['pass','fail','review'].includes(s))) throw Error('Invalid states');
  if (!['AND','OR'].includes(op)) throw Error('Invalid operator');
  const decisive=op==='AND'?'fail':'pass';
  if (states.includes(decisive)) return decisive;
  return states.includes('review')?'review':op==='AND'?'pass':'fail';
}

const normalize=s=>s.trim().replace(/\s+/g,' ').toUpperCase();
const unavailable = (page,quote) => ({page,quote,box:null});
function outcome(status,title,detail,evidence=[],logic) {
  return {status,title,detail,evidence,logic};
}
export function validDate(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d=new Date(s+'T00:00:00Z');
  return Number.isFinite(d.getTime()) && d.toISOString().slice(0,10)===s;
}
const shortDate=s=>new Date(s+'T00:00:00Z').toLocaleDateString('en-US',
  {year:'numeric',month:'short',day:'numeric',timeZone:'UTC'});

function header(kind,pages,expected) {
  const label=kind==='member'?'Member ID':'Patient name';
  const matches=[],errors=[],unknown=[];
  for (const p of pages) {
    const fields=p.facts.filter(x=>x.kind===kind);
    if (p.status!=='read') unknown.push(unavailable(p.number,'Unreadable page'));
    else if (!fields.length) unknown.push(unavailable(p.number,'No recognized '+label.toLowerCase()+' field in the header'));
    else for (const f of fields) (normalize(f.value)===normalize(expected)?matches:errors).push(f);
  }
  if (errors.length) return outcome('fail',label+' mismatch',
    'Page '+errors[0].page+' shows '+errors[0].value+'. The request lists '+expected+'. Verify the header before submission.',errors);
  if (unknown.length) return outcome('review',label+' unverified',
    'Check the original header on page '+unknown[0].page+'. '+unknown[0].quote+'.',unknown);
  return outcome('pass',label+' on every page',expected+' matches the request on all '+pages.length+' page'+(pages.length===1?'':'s')+'.',matches);
}

function chart(facts,unread) {
  const checks=facts.map(f=>{
    if (f.visual.label==='empty' && !f.value && !f.otherText) return 'fail';
    if (f.visual.label==='title' && /^(?:treatment weeks?|weeks? of treatment|weeks?|time \(weeks\))$/i.test(f.value)) return 'pass';
    return 'review';
  });
  if (checks.includes('fail')) return outcome('fail','Missing x-axis label',
    'The chart shows week numbers but no axis title. Add “Treatment week” below the ticks.',facts.filter((_,i)=>checks[i]==='fail'));
  const disagreement=facts.filter(f=>f.visual.label==='empty' && f.value);
  if (disagreement.length) return outcome('review','Chart title not visible',
    'The PDF text says “'+disagreement[0].value+'”, but the rendered chart shows no title. Verify the original.',disagreement);
  if (!facts.length || checks.includes('review') || unread.length) return outcome('review','Check the chart label',
    'Could not verify a weekly axis title from both the rendered chart and the text layer. Inspect the original.',
    [...facts.filter((_,i)=>checks[i]==='review'),...unread]);
  return outcome('pass','Chart x-axis label','The chart has a visible title, “'+facts[0].value+'”, below its weekly ticks.',facts);
}

function singleton(kind,fields,ctx) {
  const {request,policy,unread}=ctx;
  const name={expiration:'Document validity',diagnosis:'Diagnosis code',signature:'Clinician signature',service:'Requested service'}[kind];
  const review=(reason,ev=fields)=>outcome('review',name,reason,ev);
  if (!fields.length) return review('No supported '+name.toLowerCase()+' field was found. Check the source document.',unread);
  if (new Set(fields.map(f=>normalize(f.value))).size>1)
    return review('Conflicting values were found. Compare the cited entries with the original.');
  const raw=fields[0].value;
  const value=normalize(raw);
  if (kind==='signature') {
    if (/^(UNSIGNED|PENDING|NONE)$/.test(value)) return outcome('fail','Missing clinician signature',
      'The signature field is marked “'+raw+'”. Request a signed copy.',fields);
    if (!/^[\p{L}’'.-]+(?: [\p{L}’'.-]+)+, (MD|PHD|PSYD|BCBA|SLP|DO)$/iu.test(raw) ||
        /\b(?:not|unsigned|pending|draft|test|none)\b/i.test(raw))
      return review('Verify the signer and credentials manually.');
    return outcome('pass',name,'Signed by '+raw+'. Only the signature text was checked.',fields);
  }
  // Code and date are single-valued in this template. An unseen page could
  // contain conflicting evidence. Do not accept the first plausible value.
  if (unread.length) return review('Found '+raw+' on page '+fields[0].page+
    ', but unreadable pages could contain a conflicting value.',[...unread,...fields]);
  if (kind==='expiration') {
    if (!validDate(raw)) return review('The expiration is not a valid YYYY-MM-DD date.');
    return raw<request.asOf ?
      outcome('fail','Expired document','Expired '+shortDate(raw)+', before the review date of '+shortDate(request.asOf)+'. Obtain an updated copy.',fields):
      outcome('pass',name,'Valid through '+shortDate(raw)+', including the review date of '+shortDate(request.asOf)+'.',fields);
  }
  if (kind==='diagnosis') {
    if (!/^[A-Z]\d[A-Z0-9](?:\.[A-Z0-9]{1,4})?$/.test(value)) return review('Check the diagnosis field. Expected a single code.');
    const terms=policy.codes.map(code=>({code,status:value===code?'pass':'fail'}));
    const verdict=combine('OR',terms.map(t=>t.status));
    return outcome(verdict,verdict==='pass'?name:'Code outside policy',
      value+(verdict==='pass'?' matches ':' does not match ')+policy.codes.join(' or ')+'.',fields,{op:'OR',terms});
  }
  if (kind==='service') {
    const match=normalize(request.service)===value;
    return outcome(match?'pass':'fail',match?name:'Service mismatch','The referral lists '+raw+'. Expected '+request.service+'.',fields);
  }
  throw Error('No evaluator registered');
}

/** Pure evaluation. No PDF access, clock reads, network calls or in-place edits. */
export function evaluate(pages,profile,type,request) {
  if (!pages.length || pages.some((p,i)=>p.number!==i+1)) throw Error('Incomplete page sequence');
  if (![request.patient,request.member,request.service].every(x=>typeof x==='string' && x.trim()) ||
      !validDate(request.asOf)) throw Error('Invalid request context');
  const path=route(profile,type);
  const unread=pages.filter(p=>p.status!=='read').map(p=>unavailable(p.number,
    p.status==='no-text'?'No readable text layer':'Could not extract this page'));
  const fields=pages.flatMap(p=>p.facts);
  const results=path.groups.flatMap(g=>g.rules).map(id=>{
    const matching=fields.filter(f=>f.kind===id);
    const check=id==='member'||id==='patient'?header(id,pages,request[id]):
      id==='axis'?chart(matching,unread):singleton(id,matching,{request,policy:path.policy,unread});
    return {id,...check};
  });
  const overall=combine('AND',results.map(r=>r.status));
  return {path,request,overall,results};
}
