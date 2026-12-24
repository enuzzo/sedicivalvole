import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {preloadLaunchVisual,preloadVisualDocument} from '../src/launch-preload.js';
import {driveyReleaseUrl,driveyRuntimeUrl} from '../src/environments/drivey/drivey-model.js';
import {staticPath} from '../src/session/cache-policy.js';
import {buildSync} from 'esbuild';
import vm from 'node:vm';
test('both pinned iframe dependency graphs can be prepared without executing third-party code',async()=>{
 for(const entry of ['drivey/sedicivalvole.html','infinite-lights/index7.html']) {
  const urls=[];const signal=new AbortController().signal;
  await preloadVisualDocument('https://fixture.test/third-party/'+entry,signal,async(url)=>{
   urls.push(url);return new Response(await readFile(new URL('../public'+new URL(url).pathname,import.meta.url)));
  });
  assert.equal(urls.length,new Set(urls).size);
  assert(urls.every(url=>url.startsWith('https://fixture.test/third-party/'+entry.split('/')[0]+'/')));
  assert(urls.some(url=>url.endsWith(entry.startsWith('drivey')?'three.module.js':'Distortions.js')));
 }
});
test('visual preparation stops on cancellation and rejects failed resources for bounded retry',async()=>{
 const controller=new AbortController();controller.abort();let calls=0;
 await assert.rejects(preloadVisualDocument('https://fixture.test/index.html',controller.signal,async()=>{calls++;}),{name:'AbortError'});
 assert.equal(calls,0);
 await assert.rejects(preloadVisualDocument('https://fixture.test/index.html',new AbortController().signal,async()=>new Response('',{status:503})),/503/);
});
test("our own Drivey page is asked for by release, with one address for the frame and its preparation",async()=>{
 const build='20261224-1100',commit='abcdef0',kept={};
 for(const key of ['__APP_BUILD__','__APP_COMMIT__','location','fetch'])kept[key]=Object.getOwnPropertyDescriptor(globalThis,key);
 const urls=[],define=(key,value)=>Object.defineProperty(globalThis,key,{configurable:true,writable:true,value});
 try{
  define('__APP_BUILD__',build);define('__APP_COMMIT__',commit);define('location',{origin:'https://fixture.test'});
  define('fetch',async url=>{urls.push(url);return new Response(await readFile(new URL('../public'+new URL(url).pathname,import.meta.url)));});
  await preloadLaunchVisual('drivey',new AbortController().signal);
 }finally{for(const [key,value] of Object.entries(kept))value?Object.defineProperty(globalThis,key,value):delete globalThis[key];}
 const frame=driveyReleaseUrl(driveyRuntimeUrl('https://fixture.test',build),build,commit),page=new URL(frame);
 assert.equal(urls[0],frame);
 assert.equal(page.pathname,'/third-party/drivey/sedicivalvole.html');assert.equal(page.searchParams.get('cache-build'),`${build}.${commit}`);
 assert.equal(page.origin,'https://fixture.test');assert(staticPath(page.pathname));
 assert(urls.length>10&&urls.some(url=>url.endsWith('three.module.js')),'the versioned page still leads to its own files');
 assert(!urls.includes('https://fixture.test/third-party/drivey/sedicivalvole.html'),'the bare address is never asked for');
 const field=await readFile(new URL('../src/environments/drivey/drivey-field.jsx',import.meta.url),'utf8');
 assert.match(field,/driveyReleaseUrl\(driveyRuntimeUrl\(window\.location\.origin, __APP_BUILD__\), __APP_BUILD__, __APP_COMMIT__\)/);
});
test('the session cache warms a page by release and everything else by its plain address',async()=>{
 const key='20261224-1100.abcdef0',origin='https://fixture.test',listeners={},asked=[],stores=new Map();
 const body='page',sha256=Buffer.from(await crypto.subtle.digest('SHA-256',Buffer.from(body))).toString('hex');
 const assets=['/third-party/drivey/sedicivalvole.html','/third-party/drivey/js/Drivey.js'].map(path=>({path,sha256,bytes:body.length}));
 const store=()=>{const entries=new Map(),name=value=>typeof value==='string'?value:value.url;return{match:async id=>entries.get(name(id))?.clone(),put:async(id,value)=>{entries.set(name(id),value);},keys:async()=>[],delete:async()=>true};};
 const client={id:'one',url:origin+'/',visibilityState:'visible'};
 const self={location:{origin},addEventListener:(type,listener)=>{listeners[type]=listener;},clients:{get:async()=>client,matchAll:async()=>[client],claim(){}}};
 const caches={open:async name=>{if(!stores.has(name))stores.set(name,store());return stores.get(name);},keys:async()=>[],delete:async()=>true};
 const fetch=async request=>{const url=typeof request==='string'?request:request.url;asked.push(url);return url.includes('/assets/release-')?Response.json({schema:1,key,assets}):new Response(body);};
 const worker=buildSync({entryPoints:[new URL('../src/session/cache-worker.js',import.meta.url).pathname],bundle:true,write:false,format:'iife',target:'es2021'}).outputFiles[0].text;
 vm.runInNewContext(worker,{self,caches,fetch,URL,Request,Response,crypto,Uint8Array,Date,Map,Set,Promise});
 let done;listeners.message({data:{type:'BIND_ASSET_CACHE',key,warm:assets.map(item=>item.path)},source:client,ports:[],waitUntil:promise=>{done=promise;}});await done;
 assert.deepEqual(asked.slice(1),[`${origin}/third-party/drivey/sedicivalvole.html?cache-build=${key}`,`${origin}/third-party/drivey/js/Drivey.js`]);
});
