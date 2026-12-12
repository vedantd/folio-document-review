import {icon} from './assets/icons.mjs';
import {profiles,types} from './engine/policies.mjs';
import {model} from './engine/weights.mjs';

// Only render escaped text. Untrusted PDF strings never become HTML, code,
// policy expressions, filenames in links, or executable actions.
export const esc=s=>String(s).replace(/[&<>"']/g,c=>({
  '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'
}[c]));

export const samples=[
  {id:'treatment-plan',title:'Treatment plan',type:'plan',description:'3 pages · Chart and header issues'},
  {id:'corrected-plan',title:'Corrected plan',type:'plan',description:'3 pages · Updated graph and member ID'},
  {id:'hidden-title',title:'Invisible chart title',type:'plan',description:'3 pages · Text and visible ink disagree'},
  {id:'referral',title:'Referral',type:'referral',description:'1 page · Expired and unsigned'},
  {id:'diagnostic-report',title:'Diagnostic report',type:'report',description:'120 pages · Includes a scanned page'},
];
const priorities=['axis','member','patient','signature','expiration','diagnosis','service'];
export const attention=run=>run.results.filter(r=>r.status!=='pass').sort((a,b)=>
  Number(a.status==='review')-Number(b.status==='review') || priorities.indexOf(a.id)-priorities.indexOf(b.id));
const pageTag=n=>'<span class="chip">'+icon('FileText',13)+'p. '+n+'</span>';
const policyName=p=>esc(p.name)+' · '+p.region;
const choosePolicy=policy=>'<button class="selector" data-policy aria-label="Choose payer policy" aria-haspopup="dialog">'+
  icon('ShieldCheck')+policyName(policy)+'<span class="version">v'+policy.version+'</span>'+icon('ChevronDown',16)+'</button>';

function citations(r,current) {
  if (r.evidence.length<2) return '';
  const pages=[...new Set(r.evidence.map(e=>e.page))];
  const seen=pages.length>6?[...new Set([...pages.slice(0,3),...pages.slice(-2)])]:pages;
  return '<div class="refs">'+seen.map(p=>'<button data-ref="'+p+'" data-for="'+r.id+'" class="'+(p===current?'highlight':'')+'">p. '+p+'</button>').join('')+
    (pages.length>6?'<span class="chip">'+pages.length+' total</span>':'')+'</div>';
}

export function results({run,sample,active,page}) {
  const bad=attention(run), passed=run.results.filter(r=>r.status==='pass');
  const total=run.results.length;
  let html='<div class="between"><h2>Validation results</h2><div class="sum"><span class="donut" style="--pct:'+
    (100*passed.length/total)+'%"></span>'+passed.length+' of '+total+' passed</div></div>'+choosePolicy(run.path.policy);
  if (bad.length) {
    html+='<div class="group-label">Needs attention <b>'+bad.length+'</b></div>';
    html+=bad.map((r,i)=>{
      const selected=r.id===active, n=r.evidence[0]?.page;
      return '<button data-check="'+r.id+'" aria-pressed="'+selected+'" class="finding '+r.status+(selected?' active':'')+'">'+
        '<span class="num">'+(i+1)+'</span><span class="body"><span class="row-title">'+esc(r.title)+
        (n?pageTag(n):'')+'</span><span class="detail">'+(r.status==='review'?'<strong>Manual review. </strong>':'')+
        esc(r.detail)+'</span></span></button>'+(selected?citations(r,page):'');
    }).join('');
  } else {
    html+='<div class="okay">'+icon('CircleCheck',20)+'<span><strong>All document checks passed.</strong><br>Ready for a human review.</span></div>';
  }
  if (passed.length) {
    html+='<div class="group-label pass-title">Passed <b>'+passed.length+'</b></div>';
    html+=passed.map(r=>'<div class="passitem"><button class="passrow" aria-expanded="'+(active===r.id)+'" data-check="'+r.id+'">'+
      icon('CircleCheck',19)+esc(r.title)+icon('ChevronRight',16)+'</button>'+
      (active===r.id?'<div class="passdetail">'+esc(r.detail)+citations(r,page)+'</div>':'')+'</div>').join('');
  }
  if (sample==='treatment-plan'||sample==='corrected-plan') {
    const isDraft=sample==='treatment-plan';
    html+='<div class="foot"><button class="btn" data-sample="'+(isDraft?1:0)+'">'+icon(isDraft?'FileCheck2':'FileText')+
      (isDraft?'View corrected PDF':'View original PDF')+'</button></div>';
  }
  return html;
}

const label={pass:'Passed',fail:'Failed',review:'Review'};
const status=s=>'<span class="sign '+s+'">'+label[s]+'</span>';
const timing=v=>v<1?'&lt;1 ms':Math.round(v).toLocaleString('en-US')+' ms';
const codes={patient:'Patient name',member:'Member ID',signature:'Signature',diagnosis:'Diagnosis',expiration:'Expiration',axis:'Chart label',service:'Service'};
export function trace({run,pages,chunks,workers,hash,times,cached,extractor}) {
  const read=pages.filter(p=>p.status==='read').length;
  const visual=pages.flatMap(p=>p.facts).find(f=>f.kind==='axis');
  const {policy,groups,type}=run.path;
  const holdout=model.syntheticHoldout;
  const unread=pages.filter(p=>p.status!=='read');
  const stats=[['Pages read',read+' / '+pages.length],['Chunks',chunks.length],['Extraction',cached?'Reused':timing(times.read)],['Evaluation',timing(times.rules)]];
  return '<div class="trace-head between"><div class="inline"><h2>Run trace</h2>'+status(run.overall)+'</div><button class="btn" id="json">'+icon('Download')+'Export JSON</button></div>'+
    '<div class="card stats">'+stats.map(([a,b])=>'<div><span>'+a+'</span><strong>'+b+'</strong></div>').join('')+'</div>'+
    '<div class="trace-grid"><div class="stack"><div class="card pad"><h2>Rule evaluation</h2><p class="support">'+
    'Every required check must pass. Choose a row to see its source.</p>'+
    groups.map(g=>'<h3 class="group-label">'+esc(g.name)+' <span>AND</span></h3>'+
      g.rules.map(id=>{
        const r=run.results.find(t=>t.id===id),first=r.evidence[0];
        return '<button class="logic" data-check="'+id+'"><span class="body"><strong>'+codes[id]+'</strong>'+
          (r.logic?'<span class="logic-or">'+r.logic.terms.map(t=>'<span class="'+t.status+'">'+t.code+'</span>').join(' OR ')+'</span>':'')+
          '<span class="detail">'+esc(r.detail)+'</span></span>'+(first?pageTag(first.page):'')+status(r.status)+icon('ChevronRight',15)+'</button>';
      }).join('')).join('')+'</div>'+
    '<div class="card pad"><h2>Page coverage</h2><p class="support">Up to '+workers+' concurrent '+(workers===1?'chunk':'chunks')+'. Evidence is merged in page order.</p>'+
    unread.map(p=>'<button class="alert" data-page="'+p.number+'">Page '+p.number+' · '+(p.status==='no-text'?'No text layer':'Extraction failed')+' · Inspect original</button>').join('')+
    '<div class="chunks">'+chunks.map(c=>'<button data-page="'+c.from+'" class="'+(unread.some(p=>p.number>=c.from&&p.number<=c.to)?'warn':'')+
      '"><strong>p. '+c.from+(c.from!==c.to?'–'+c.to:'')+'</strong><span>'+timing(c.ms)+'</span></button>').join('')+'</div></div></div>'+
    '<div class="stack"><div class="card pad"><h2>Policy route</h2>'+choosePolicy(policy)+
    '<dl>'+[['Specialty',run.request.service],['Document',types[type]],['As of',run.request.asOf],['Chart title',type==='plan'&&policy.axis?'Required':'Out of scope']].map(([a,b])=>
    '<div><dt>'+a+'</dt><dd>'+esc(b)+'</dd></div>').join('')+'</dl><p class="support">Switching payer reuses page evidence. The fictional policies differ on the chart requirement.</p></div>'+
    (visual?'<div class="card pad"><h2>Chart evidence</h2><p class="support">A local classifier looks for a title below the ticks. The text layer must also identify a supported label.</p>'+
      '<dl><div><dt>Model</dt><dd>'+model.id+'</dd></div><div><dt>Title score</dt><dd>'+(visual.visual.score??'Unavailable')+'</dd></div><div><dt>Extracted title</dt><dd>'+esc(visual.value||'None')+'</dd></div></dl>'+
      '<p class="support">Scores from 0.15 to 0.85 are deferred. This score describes the crop, not the likelihood of approval.</p>'+
      '<details><summary>Model evaluation</summary><p class="support">Trained on '+model.trainSize+' synthetic crops. Of '+holdout.n+' held-out synthetic crops, '+holdout.correct+' were correct and '+holdout.review+' were deferred. No clinical data was used.</p></details></div>':'')+
    '<div class="card pad"><h2>Document fingerprint</h2><code>'+hash+'</code><p class="support">SHA-256 · '+extractor+'. The report includes evidence, page coordinates, rules, and timings. All computation stays in this tab.</p></div></div></div>';
}

export function choices(current) {
  return '<p class="support">Choose a synthetic PDF. Each file runs through the same extraction pipeline.</p>'+
    samples.map((s,i)=>'<button class="option" data-sample="'+i+'">'+icon(i===1?'FileCheck2':'FileText',21)+
      '<span class="body"><strong>'+s.title+'</strong><span class="detail">'+s.description+'</span></span>'+(s.id===current?icon('Check'):'')+'</button>').join('');
}
export function policies(current) {
  return '<p class="support">Apply another fictional policy to the same evidence. Both check member IDs on every page.</p>'+
    Object.entries(profiles).map(([id,p])=>'<button class="option" data-profile="'+id+'">'+icon('ShieldCheck',22)+
      '<span class="body"><strong>'+policyName(p)+' · v'+p.version+'</strong><span class="detail">'+
      (p.axis?'Treatment plans require a labeled x-axis.':'No chart label requirement for treatment plans.')+'</span></span>'+(id===current?icon('Check'):'')+'</button>').join('');
}

export const upload='<form id="import"><p class="support">Use synthetic documents only. The reader supports English text PDFs in the sample layout. Scans and unfamiliar fields may need review.</p>'+
  '<label class="drop">PDF file · up to 12 MB and 150 pages<input name="file" type="file" required accept=".pdf,application/pdf"></label>'+
  '<label>Document type<select name="type">'+Object.entries(types).map(([id,title])=>'<option value="'+id+'">'+title+'</option>').join('')+'</select></label>'+
  '<div class="form-row"><label>Expected patient<input name="patient" maxlength="70" required placeholder="Maya Chen"></label><label>Expected member ID<input name="member" required maxlength="45" placeholder="NS-482719"></label></div>'+
  '<div class="form-row"><label>Service<input name="service" maxlength="60" required value="ABA therapy"></label><label>Review date<input type="date" name="asOf" required value="2026-12-11"></label></div>'+
  '<p class="support">Your PDF stays in memory in this tab. No file is submitted to a payer.</p><button class="btn primary">Run checks</button></form>';
export const source='<p class="support">Folio is an independent engineering demo inspired by Evan Rubel’s “Validating Clinical Documents at Scale” for Silna Health. The patients, documents and policies are fictional.</p>'+
  '<h3>Inside the project</h3><p class="support">PDF extraction, local model weights, training code, versioned rules, a test suite and a walkthrough. Run the included app on localhost without API keys.</p>'+
  '<p class="support">This local copy includes the full project. See README.md and WALKTHROUGH.md in the project root.</p>';
