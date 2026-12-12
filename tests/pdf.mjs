import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {extract} from '../dist/engine/extract.mjs';
const require=createRequire(import.meta.url);
const {createCanvas}=require('@napi-rs/canvas');
const pdfjs=await import(require.resolve('pdfjs-dist/legacy/build/pdf.mjs'));
const standardFontDataUrl=require.resolve('pdfjs-dist/package.json').replace('package.json','standard_fonts/');
export async function sample(name,options) {
  const data=new Uint8Array(await readFile(new URL('../dist/samples/'+name+'.pdf',import.meta.url)));
  const task=pdfjs.getDocument({data,standardFontDataUrl,isEvalSupported:false,verbosity:0});
  const pdf=await task.promise;
  try {return await extract(pdf,createCanvas,options);}
  finally {await task.destroy();}
}
