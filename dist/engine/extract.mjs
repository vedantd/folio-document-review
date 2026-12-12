import {WIDTH, HEIGHT, predict} from './vision.mjs';

export const EXTRACTOR = 'layout-1.0.0';
export const MAX_PAGES = 150;
export const MAX_BYTES = 12 * 1024 * 1024;
const fields = [
  ['patient', /^patient(?: name)?\s*:\s*(.+)$/i],
  ['member', /^(?:member|policy|insurance policy) id\s*:\s*(.+)$/i],
  ['diagnosis', /^(?:diagnosis|ICD-10)(?: code)?\s*:\s*(.+)$/i],
  ['expiration', /^(?:valid until|expires|expiration date)\s*:\s*(.+)$/i],
  ['signature', /^(?:electronically signed by|signature)\s*:\s*(.+)$/i],
  ['service', /^(?:requested service|service)\s*:\s*(.+)$/i],
];

const clamp = n => Math.min(1, Math.max(0, n));
const precision = n => Math.round(n * 100000) / 100000;

/** Every box is [left,top,width,height] relative to the rotated page. */
function box(v,x,y,w,h) {
  const left=clamp(x/v.width), top=clamp(y/v.height);
  return [left,top,clamp((x+w)/v.width)-left,clamp((y+h)/v.height)-top].map(precision);
}

function layout(items, viewport) {
  if (items.length > 20000) throw Error('Page content limit');
  const words = [];
  for (const item of items) {
    const text = item.str?.normalize('NFKC').replace(/\s+/g,' ').trim();
    if (!text) continue;
    const [x,y] = viewport.convertToViewportPoint(...item.transform.slice(4));
    const {width:w, height:h} = item;
    if (![x,y,w,h].every(Number.isFinite) || !w || !h) continue;
    // Only horizontal lines are supported in this narrowly scoped reader.
    if (Math.abs(item.transform[1])>.1 || x<0 || y<0 || x>viewport.width || y>viewport.height) continue;
    words.push({x,y,w,h,text});
  }
  const rows = [];
  for (const word of words.sort((a,b)=>a.y-b.y)) {
    const prev=rows.at(-1);
    if (prev && Math.abs(word.y-prev.y)<2.5) prev.words.push(word);
    else rows.push({y:word.y,words:[word]});
  }
  // Letterhead and patient fields often share a baseline. Separate distant
  // header columns, but preserve horizontal key/value pairs in body tables.
  const lines=[];
  for (const {y,words} of rows) {
    words.sort((a,b)=>a.x-b.x);
    let line;
    for (const w of words) {
      const prev=line?.words.at(-1);
      if (!prev || (y<viewport.height*.16 && w.x-prev.x-prev.w>viewport.width*.12)) {
        line={y,words:[]};
        lines.push(line);
      }
      line.words.push(w);
    }
  }
  return lines.map(({y,words})=>{
    const text = words.map(w=>w.text).join(' ');
    const x = words[0].x, w = Math.max(...words.map(t=>t.x+t.w))-x;
    const h = Math.max(...words.map(t=>t.h));
    return {text,x,y,w,h,box:box(viewport,x-4,y-h-3,w+8,h+9)};
  });
}

/** Locate the strip from geometry, never from the sample filename or page number. */
async function readChart(page, rows, v, makeCanvas) {
  const ticks=rows.filter(r=>/^(?:(?:wk|week)\s*\d+\s*){3,}$/i.test(r.text) && r.w>v.width*.4);
  if (!ticks.length) return [];
  const charts=[];
  for (const row of ticks.slice(0,4)) {
    const {x,y,w,h}=row;
    const crop={x,y:y+h*.45,w,h:h*3};
    const labels=rows.filter(r=>r.y>crop.y && r.y<crop.y+crop.h && r.x<x+w && r.x+r.w>x);
    const title=labels.find(r=>Math.abs((r.x+r.w/2)-(x+w/2))<w*.13);
    const region=box(v,x-4,y-h-5,w+8,h*4.8);
    let prediction;
    try {
      if (w<120 || h<6 || crop.y+crop.h>v.height || crop.x+w>v.width) throw Error('Invalid crop');
      const surface=makeCanvas(WIDTH,HEIGHT);
      const ctx=surface.getContext('2d',{willReadFrequently:true});
      const sx=WIDTH/crop.w, sy=HEIGHT/crop.h;
      await page.render({canvasContext:ctx,viewport:v,transform:[sx,0,0,sy,-crop.x*sx,-crop.y*sy],
        background:'#ffffff'}).promise;
      const bytes=ctx.getImageData(0,0,WIDTH,HEIGHT).data;
      const gray=Uint8Array.from({length:WIDTH*HEIGHT},(_,i)=>(
        (bytes[i*4]*3+bytes[i*4+1]*6+bytes[i*4+2])/10));
      prediction=predict(gray);
    } catch {
      prediction={label:'uncertain',score:null,error:'Could not render chart region'};
    }
    charts.push({kind:'axis',page:page.pageNumber,box:region,value:title?.text ?? '',
      quote:[row.text,...labels.map(l=>l.text)].join(' | ').slice(0,320),
      visual:prediction, otherText:labels.length>0 && !title});
  }
  if (ticks.length>4) throw Error('Too many charts');
  return charts;
}

export async function readPage(page, makeCanvas) {
  const v=page.getViewport({scale:1});
  if (v.rotation || v.width<1 || v.height<1 || v.width*v.height>8e6) throw Error('Unsupported layout');
  const rows=layout((await page.getTextContent()).items,v);
  const facts=[];
  for (const row of rows) {
    for (const [kind,pattern] of fields) {
      const match=pattern.exec(row.text);
      if (!match) continue;
      if ((kind==='patient' || kind==='member') && row.y>v.height*.16) continue;
      if (row.text.length>320 || facts.length>120) throw Error('Field limit');
      facts.push({kind,value:match[1].trim(),quote:row.text,box:row.box,page:page.pageNumber});
    }
  }
  facts.push(...await readChart(page,rows,v,makeCanvas));
  return {number:page.pageNumber, status:rows.length?'read':'no-text',facts};
}

// Runtime boundary for adapters. Reject the whole page on malformed output.
// An incomplete page can never silently disappear from the reducer.
export function checkedPage(p,expected) {
  if (p.number!==expected || !['read','no-text'].includes(p.status) || !Array.isArray(p.facts) ||
      (p.status!=='read' && p.facts.length)) throw Error('Bad page');
  for (const f of p.facts) {
    const b=f.box;
    if (f.page!==expected || ![...fields.map(a=>a[0]),'axis'].includes(f.kind)
        || typeof f.value!=='string' || typeof f.quote!=='string' || !f.quote
        || !Array.isArray(b) || b.length!==4 || !b.every(n=>Number.isFinite(n) && n>=0 && n<=1)
        || b[2]<=0 || b[3]<=0 || b[0]+b[2]>1.00002 || b[1]+b[3]>1.00002)
      throw Error('Bad observation');
    if (f.kind==='axis' && (!['empty','uncertain','title'].includes(f.visual?.label)
        || !(f.visual.score===null && f.visual.label==='uncertain' ||
          Number.isFinite(f.visual.score) && f.visual.score>=0 && f.visual.score<=1)))
      throw Error('Bad model result');
  }
  return p;
}

/** Use bounded fan-out and reassemble in page order, including failed pages. */
export async function collect(count, read, {size=10, workers=3, signal, progress=()=>{}}={}) {
  if (!Number.isInteger(count) || count<1 || count>MAX_PAGES) throw Error('Use a PDF with 1 to 150 pages.');
  if (![size,workers].every(n=>Number.isInteger(n) && n>0)) throw Error('Invalid scheduling options');
  const pages=new Array(count);
  const chunks=Array.from({length:Math.ceil(count/size)},(_,i)=>({
    from:1+i*size, to:Math.min(count,(i+1)*size)
  }));
  let cursor=0,done=0;
  async function worker() {
    while (cursor<chunks.length) {
      const part=chunks[cursor++];
      const start=performance.now();
      for (let n=part.from;n<=part.to;n++) {
        signal?.throwIfAborted();
        try { pages[n-1]=checkedPage(await read(n),n); }
        catch { pages[n-1]={number:n,status:'unreadable',facts:[]}; }
        signal?.throwIfAborted();
        progress(++done,count);
      }
      part.ms=+(performance.now()-start).toFixed(2);
    }
  }
  await Promise.all(Array.from({length:Math.min(workers,chunks.length)},worker));
  return {pages,chunks,workers:Math.min(workers,chunks.length)};
}

export async function extract(pdf,makeCanvas,options) {
  return collect(pdf.numPages,async n=>{
    const page=await pdf.getPage(n);
    try { return await readPage(page,makeCanvas); } finally { page.cleanup(); }
  },options);
}

export async function fingerprint(bytes) {
  if (bytes.length>MAX_BYTES) throw Error('Choose a file under 12 MB.');
  const hash=await crypto.subtle.digest('SHA-256',bytes);
  return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
}
