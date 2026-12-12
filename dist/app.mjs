import * as pdfjs from './vendor/pdf.min.mjs';
import {icon} from './assets/icons.mjs';
import {EXTRACTOR,extract,fingerprint,MAX_BYTES,MAX_PAGES} from './engine/extract.mjs';
import {evaluate} from './engine/evaluate.mjs';
import {demoRequest,types} from './engine/policies.mjs';
import * as ui from './views.mjs';
import {reportFor} from './engine/report.mjs';

pdfjs.GlobalWorkerOptions.workerSrc=new URL('./vendor/pdf.worker.min.mjs',import.meta.url).href;
const $=id=>document.getElementById(id);
const canvas=(width,height)=>Object.assign(document.createElement('canvas'),{width,height});
document.querySelectorAll('[data-i]').forEach(el=>el.outerHTML=icon(el.dataset.i));
let state, view='review', profile='northstar', token=0, controller, drawing, rendering=0, messageTimer;

function notify(text) {
  clearTimeout(messageTimer);
  $('toast').textContent=text;
  $('toast').hidden=false;
  messageTimer=setTimeout(()=>$('toast').hidden=true,2800);
}

function modal(title,content) {
  $('dialog').innerHTML='<div class="between"><h2 id="dialog-title">'+title+'</h2><button aria-label="Close" class="square" id="close">'+icon('X')+'</button></div>'+content;
  $('close').onclick=()=>$('dialog').close();
  $('dialog').showModal();
}

function compute(doc,reused) {
  const started=performance.now();
  const run=evaluate(doc.pages,profile,doc.type,doc.request);
  doc.times.rules=+(performance.now()-started).toFixed(3);
  doc.run=run;
  doc.cached=reused;
  const focus=ui.attention(run)[0];
  doc.active=focus?.id??null;
  doc.page=focus?.evidence[0]?.page??1;
}

function visibility() {
  $('review').hidden=!state || view!=='review' || !$('busy').hidden;
  $('trace').hidden=!state || view!=='trace' || !$('busy').hidden;
  document.querySelectorAll('[data-view]').forEach(b=>{
    if (b.dataset.view===view) b.setAttribute('aria-current','page');
    else b.removeAttribute('aria-current');
  });
}

function show() {
  visibility();
  if (!state) return;
  $('title').textContent=state.title;
  $('meta').innerHTML=[state.request.patient,state.request.service,state.pages.length+' page'+(state.pages.length===1?'':'s')]
    .map(s=>'<span>'+ui.esc(s)+'</span>').join('');
  $('filename').textContent=state.name;
  $('filename').title=state.name;
  if(view==='trace') $('trace').innerHTML=ui.trace(state);
  else {
    $('results').innerHTML=ui.results(state);
    draw(true);
  }
}

// One generation owns the screen. A slow read or raster from an earlier
// selection cannot replace a more recent run. Keep the previous good PDF if
// importing a new one fails.
async function load(input) {
  const id=++token;
  controller?.abort();
  controller=new AbortController();
  const {signal}=controller;
  $('error').hidden=true;
  $('busy').hidden=false;
  $('recheck').disabled=true;
  $('loading').textContent='Reading document…';
  visibility();
  let task;
  try {
    let bytes=input.bytes;
    if (!bytes) {
      const res=await fetch('./samples/'+input.sample+'.pdf',{signal});
      if (!res.ok) throw Error('Could not load the sample. Please try again.');
      bytes=new Uint8Array(await res.arrayBuffer());
    }
    const hash=await fingerprint(bytes);
    signal.throwIfAborted();
    task=pdfjs.getDocument({data:bytes.slice(),isEvalSupported:false,maxImageSize:16000000,
      stopAtErrors:true,verbosity:0,useSystemFonts:true});
    const pdf=await task.promise;
    signal.throwIfAborted();
    if(pdf.numPages>MAX_PAGES) throw Error('Use a PDF with at most 150 pages.');
    const start=performance.now();
    const data=await extract(pdf,canvas,{signal,progress:(done,total)=>{
      if (id===token) $('loading').textContent='Reading page '+done+' of '+total+'…';
    }});
    signal.throwIfAborted();
    const next={...input,bytes,hash,pdf,task,...data,extractor:EXTRACTOR,zoom:1,times:{read:+(performance.now()-start).toFixed(2)}};
    compute(next,false);
    drawing?.cancel();
    const old=state;
    state=next;
    task=null;
    if (old) old.task.destroy().catch(()=>{});
    if (input.repeat) notify('Rechecked '+data.pages.length+' page'+(data.pages.length===1?'':'s')+' · '+next.run.results.length+' checks');
  } catch(e) {
    if (id===token) {
      $('error').hidden=false;
      $('error').textContent=e.name==='PasswordException'?'This document is password protected. Use an unlocked synthetic PDF.':
        e.message?.startsWith('Use a PDF')?e.message:'Could not open this PDF. Check the file and the request fields, then try again.';
      if (!state) console.error('Initial PDF failed',e.name,e.message);
    }
  } finally {
    if (task) task.destroy().catch(()=>{});
    if (id===token) {
      $('busy').hidden=true;
      $('recheck').disabled=!state;
      show();
    }
  }
}

function sample(index) {
  const {id,title,type}=ui.samples[index];
  view='review';
  return load({sample:id,name:id+'.pdf',title,type,request:demoRequest});
}

function mark(focus) {
  const r=state.run.results.find(r=>r.id===state.active);
  const num=ui.attention(state.run).findIndex(b=>b.id===state.active)+1;
  const matches=r?.evidence.filter(f=>f.page===state.page && f.box)??[];
  $('overlay').innerHTML=matches.map(({box:[x,y,w,h]})=>
    '<div class="mark '+r.status+'" style="left:'+x*100+'%;top:'+y*100+'%;width:'+w*100+'%;height:'+h*100+'%">'+
    '<span>'+(num||icon('Check',14))+'</span></div>').join('');
  const selected=$('overlay').firstElementChild;
  if (!focus) return;
  const vp=$('viewport');
  vp.scrollTop=0;
  vp.scrollLeft=0;
  if (!selected) return;
  const rect=selected.getBoundingClientRect(), parent=vp.getBoundingClientRect();
  if (rect.bottom>parent.bottom-16) vp.scrollTop=rect.top-parent.top-vp.clientHeight*.44;
  if (rect.right>parent.right) vp.scrollLeft=rect.left-parent.left-(vp.clientWidth-rect.width)/2;
}

async function draw(focus=false) {
  if (!state || $('review').hidden) return;
  const id=++rendering, n=state.page;
  drawing?.cancel();
  $('page').value=n;
  $('count').textContent='/ '+state.pages.length;
  $('prev').disabled=n===1;
  $('next').disabled=n===state.pages.length;
  $('minus').disabled=state.zoom<=0.7;
  $('plus').disabled=state.zoom>=2;
  $('scale').textContent=Math.round(state.zoom*100)+'%';
  try {
    const page=await state.pdf.getPage(n);
    if(id!==rendering) return;
    const paper=$('paper'), vp=$('viewport'), unit=page.getViewport({scale:1});
    const w=(vp.clientWidth-2*parseFloat(getComputedStyle(vp).paddingLeft))*state.zoom;
    const scale=Math.min(w/unit.width*Math.max(1.6,devicePixelRatio),Math.sqrt(7500000/(unit.width*unit.height)));
    const v=page.getViewport({scale});
    const surface=canvas(Math.ceil(v.width),Math.ceil(v.height));
    drawing=page.render({canvasContext:surface.getContext('2d'),viewport:v});
    await drawing.promise;
    if(id!==rendering) return;
    paper.style.width=w+'px';
    paper.style.aspectRatio=unit.width+' / '+unit.height;
    surface.id='pdf';
    surface.setAttribute('aria-label','Page '+n+' of '+state.name);
    $('pdf').replaceWith(surface);
    mark(focus);
  } catch(e) {
    if (id===rendering && e.name!=='RenderingCancelledException') {
      $('overlay').replaceChildren();
      $('pdf').width=0;
      notify('This page could not be rendered. Check the original PDF.');
    }
  }
}

function jump(n) {
  if (!Number.isInteger(n) || n<1 || n>state.pages.length) {
    $('page').value=state.page;
    return;
  }
  state.page=n;
  $('results').innerHTML=ui.results(state);
  draw(true);
}

function inspect(id,ref) {
  const r=state.run.results.find(x=>x.id===id);
  const collapsed=view==='review' && state.active===id && r.status==='pass' && !ref;
  state.active=collapsed?null:id;
  state.page=ref||r.evidence[0]?.page||1;
  view='review';
  show();
  if(matchMedia('(max-width: 900px)').matches || $('review').getBoundingClientRect().top< -20)
    $('review').scrollIntoView({block:'start'});
  if (!ref) $('results').querySelector('[data-check="'+id+'"]')?.focus({preventScroll:true});
}

function save(blob,name) {
  const a=document.createElement('a');
  a.href=URL.createObjectURL(blob);
  a.download=name;
  a.click();
  setTimeout(()=>URL.revokeObjectURL(a.href),3000);
}

$('prev').onclick=()=>jump(state.page-1);
$('next').onclick=()=>jump(state.page+1);
$('page').onchange=e=>jump(Number(e.target.value));
$('page').onkeydown=e=>{if(e.key==='Enter') e.target.blur();};
for(const [name,step] of [['minus',-.1],['plus',.1],['scale',0]]) {
  $(name).onclick=()=>{
    state.zoom=step?+(state.zoom+step).toFixed(1):1;
    draw(true);
  };
}
$('download').onclick=()=>save(new Blob([state.bytes],{type:'application/pdf'}),state.name);
$('source').onclick=()=>modal('Source code',ui.source);
$('choose').onclick=()=>modal('Example documents',ui.choices(state?.sample));
$('open').onclick=()=>modal('Open a synthetic PDF',ui.upload);
$('recheck').onclick=()=>{
  if(!state) return;
  const {bytes,name,title,type,request,sample}=state;
  load({bytes,name,title,type,request,sample,repeat:true});
};

document.addEventListener('submit',async e=>{
  if(e.target.id!=='import') return;
  e.preventDefault();
  const {file,type,...request}=Object.fromEntries(new FormData(e.target));
  if (file.size>MAX_BYTES) return notify('This file exceeds the 12 MB limit.');
  if (Object.values(request).some(v=>!v.trim())) return notify('Complete each request field.');
  const bytes=new Uint8Array(await file.arrayBuffer());
  $('dialog').close();
  view='review';
  load({name:file.name,title:types[type],bytes,type,request});
});

document.addEventListener('click',e=>{
  const target=e.target.closest('button');
  if (!target) return;
  const d=target.dataset;
  if ('view' in d) { view=d.view;show(); }
  if ('sample' in d) {
    $('dialog').close();
    sample(Number(d.sample));
  }
  if ('policy' in d) modal('Payer policy',ui.policies(profile));
  if ('profile' in d) {
    $('dialog').close();
    if (profile===d.profile) return;
    const before=state.run.results.length;
    profile=d.profile;
    compute(state,true);
    show();
    notify('Reused page evidence · '+before+' checks → '+state.run.results.length+' checks');
  }
  if ('check' in d) inspect(d.check);
  if ('ref' in d) inspect(d.for,Number(d.ref));
  if ('page' in d) {
    view='review';
    state.page=Number(d.page);
    state.active=null;
    show();
    window.scrollTo(0,0);
  }
  if (target.id==='json') {
    const report=reportFor(state);
    save(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}),'folio-'+state.hash.slice(0,10)+'.json');
  }
});
let previousWidth=0;
new ResizeObserver(([entry])=>{
  if (previousWidth!==entry.contentRect.width && entry.contentRect.width>0) {
    previousWidth=entry.contentRect.width;
    draw(true);
  }
}).observe($('viewport'));
sample(0);
