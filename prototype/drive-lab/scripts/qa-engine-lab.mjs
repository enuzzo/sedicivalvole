const { chromium } = await import(process.env.PLAYWRIGHT_MODULE || 'playwright');
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
// Browser check of the Engine LAB "Listening Console" (src/engine/lab.jsx).
// Local QA only: the compiled option substitutes an authenticated-page fixture,
// never a real owner's login or credentials. All sending endpoints are blocked.
const url = process.env.QA_URL || 'http://127.0.0.1:5173/lab.html';
assert.ok(['127.0.0.1', 'localhost'].includes(new URL(url).hostname), 'Use a local test server');
const endSecond = process.env.QA_SHORT === '1' ? 18 : 68;
const out = process.env.QA_OUTPUT || '/tmp/sedicivalvole-engine-ab-qa'; await fs.mkdir(out,{recursive:true});

// Expected labels and candidate pairs come from the LAB's own model. The
// namespace import lets a source tree without comparisonPairs load too.
const model = await build({stdin:{contents:"export * as comparison from './lab-comparison.js'; export { ENGINE_COMBUSTION_VOICES } from './catalogue.js';",
 resolveDir:fileURLToPath(new URL('../src/engine/',import.meta.url))},bundle:true,platform:'node',format:'esm',write:false});
const { comparison, ENGINE_COMBUSTION_VOICES } = await import(`data:text/javascript;base64,${Buffer.from(model.outputFiles[0].text).toString('base64')}`);
const combustionVoice = ENGINE_COMBUSTION_VOICES[0].id;
const pairs = comparison.comparisonPairs?.(combustionVoice) ?? [];
const candidatePair = pairs.find(pair => pair.id !== comparison.PUBLISHED_PAIR) ?? null;
if (comparison.comparisonPairs) assert.ok(candidatePair,'comparisonPairs offers no candidate to check');

const browser=await chromium.launch({headless:true,executablePath:process.env.CHROME_EXECUTABLE || undefined,args:['--mute-audio']});
const result={url, replaySeconds:endSecond, compiledFixture:Boolean(process.env.QA_INLINE), candidatePair:candidatePair?.id ?? 'none in this source', errors:[],mail:[],takes:[],screens:[]};
let page;
try{
 page=await browser.newPage({viewport:{width:773,height:601},acceptDownloads:true});
 page.on('pageerror',e=>result.errors.push(e.message));
 await page.route(/\/(?:api\/(?:send-diagnostic|session-report)|lab\/send)\.php/,r=>{result.mail.push(r.request().url());return r.abort();});
 if(process.env.QA_INLINE){
  const php=await fs.readFile(process.env.QA_INLINE,'utf8');
  const head=php.slice(php.toLowerCase().indexOf('<!doctype html>'),php.indexOf('<body>')+6);
  const app=php.slice(php.indexOf('<div id="lab-root"></div>'),php.lastIndexOf('<?php endif; ?>'));
  const html=(head+app+'</body></html>').replace(/<\?=\s*htmlspecialchars\(\$nonce[\s\S]*?\?>/g,'local-qa').replace(/<\?=[\s\S]*?\?>/g,'"local-qa-unused"');
  assert.ok(!html.includes('<?'));assert.ok(!html.includes('name="password"'));
  await page.route('**/lab/',r=>r.fulfill({contentType:'text/html',body:html}));
 }

 // Count contexts, undisposed Engine worklets and running sample loops, and keep
 // the peaks: a moment with two voices fails even between the checks below.
 await page.addInitScript(()=>{
  const qa=window.qa={contexts:0,modules:[],voices:[],loops:new Set(),peakVoices:0,peakLoops:0,processorError:false};
  qa.live=()=>({contexts:qa.contexts,voices:qa.voices.filter(v=>!v.disposed).length,loops:qa.loops.size});
  const Native=AudioContext;
  window.AudioContext=class extends Native{
   constructor(...args){super(...args);qa.contexts++;const load=this.audioWorklet.addModule.bind(this.audioWorklet);
    this.audioWorklet.addModule=url=>{qa.modules.push(String(url));return load(url);};}
   createBufferSource(){const source=super.createBufferSource(),start=source.start.bind(source),stop=source.stop.bind(source);
    source.start=(...args)=>{start(...args);if(source.loop){qa.loops.add(source);qa.peakLoops=Math.max(qa.peakLoops,qa.loops.size);}};
    source.stop=(...args)=>{stop(...args);qa.loops.delete(source);};return source;}
  };
  const Voice=AudioWorkletNode;
  window.AudioWorkletNode=class extends Voice{
   constructor(...args){super(...args);const voice={options:args[2]?.processorOptions ?? null,disposed:false};
    const send=this.port.postMessage.bind(this.port);this.port.postMessage=(...message)=>{if(message[0]==='dispose')voice.disposed=true;send(...message);};
    this.addEventListener('processorerror',()=>{qa.processorError=true;});
    qa.voices.push(voice);qa.peakVoices=Math.max(qa.peakVoices,qa.live().voices);}
  };
 });

 const stopButton=page.getByRole('button',{name:'STOP AUDIO',exact:true});
 const noteField=page.getByLabel('Listening note',{exact:true});
 const saveButton=page.getByRole('button',{name:'SAVE VERDICT'});
 const history=page.locator('.engine-listening-notes');
 const chooseB=()=>page.getByRole('group',{name:'Which sounds better?'}).getByRole('button',{name:'B',exact:true}).click();
 const chooseEngine=id=>page.getByLabel('Comparison engine').selectOption(id);
 const savedCount=count=>page.getByText(`${count} saved ${count===1?'note':'notes'}`,{exact:true}).waitFor();
 const live=()=>page.evaluate(()=>window.qa.live());
 const openEngineLab=async()=>{await page.getByLabel('LAB visual tool').selectOption('engine');await page.getByRole('heading',{name:'Engine LAB',exact:true}).waitFor();};
 // "Listened A 16s · B 0s" is the LAB's own count of completed seconds.
 const listened=()=>page.locator('.elab-listen .elab-meta').textContent().then(text=>Object.fromEntries([...text.matchAll(/\b([AB]) (\d+)s/g)].map(([,key,seconds])=>[key,Number(seconds)])));
 const reach=(key,seconds,timeout)=>page.waitForFunction(({key,seconds})=>Number(document.querySelector('.elab-listen .elab-meta')?.textContent.match(new RegExp(`\\b${key} (\\d+)s`))?.[1])>=seconds,{key,seconds},{timeout});
 const status=text=>page.locator('.elab-status').getByText(text,{exact:true}).waitFor();

 async function take(profile,pair,key,label){
  await page.getByRole('button',{name:`PLAY ${key} · ${label}`,exact:true}).click();
  await reach(key,16,60000);
  const state=JSON.parse(await page.locator('.elab-advanced pre').textContent());
  // Every calibration shares the urban schedule: second gear at 30 km/h.
  assert.equal(Math.round(state.evidence.speedKmh),30);assert.equal(state.gear,2);
  // The runtime reports what its one bank holds; nothing else may be sounding.
  const bank=state.events.findLast(event=>event.type==='engine.bank.ready');
  const sounding=await live();
  assert.deepEqual(sounding,{contexts:1,voices:bank.renderer==='sample'?0:1,loops:bank.clips});
  const voice=sounding.voices?await page.evaluate(()=>window.qa.voices.at(-1).options):null;
  result.takes.push({profile,pair:pair?.id ?? null,key,label,at16:{gear:state.gear,rpm:state.rpm},renderer:bank.renderer,sounding,voice});
  console.log(profile,pair?.id ?? '',key,'30 km/h gear',state.gear,bank.renderer);
  await reach(key,endSecond,65000);
  if(endSecond<68){await stopButton.click();await status('Take stopped. Play A or B to restart.');}
  else await status('Replay complete. Give your verdict on the right.');
  assert.ok(await stopButton.isDisabled());
  assert.deepEqual(await live(),{contexts:1,voices:0,loops:0});
  console.log(profile,pair?.id ?? '',key,'complete');
  return voice;
 }

 /** Play A and B, save a verdict for B and export it; returns both voices. */
 async function compare(profile,pair,note,count){
  await chooseEngine(profile);
  if(pair) await page.getByRole('group',{name:'What to compare'}).getByRole('button',{name:pair.label,exact:true}).click();
  const labels=comparison.comparisonCalibrations(profile,pair?.id),voices={};
  for(const key of ['A','B']) voices[key]=await take(profile,pair,key,labels[key]);
  const seconds=await listened();
  assert.ok(seconds.A>=endSecond&&seconds.B>=endSecond);
  await chooseB();await noteField.fill(note);await saveButton.click();
  await page.getByText('Verdict saved on this device.',{exact:true}).waitFor();await savedCount(count);
  const download=page.waitForEvent('download');await page.getByRole('button',{name:'EXPORT NOTES',exact:true}).click();await (await download).saveAs(out+'/notes.json');
  const exported=JSON.parse(await fs.readFile(out+'/notes.json','utf8'));
  assert.equal(exported.schema,'engine-listening-export.v1');assert.equal(exported.notes.length,count);
  const entry=exported.notes.at(-1);
  assert.equal(entry.profile,profile);assert.equal(entry.preference,'B');assert.equal(entry.note,note);
  assert.deepEqual(entry.listenedSeconds,seconds);assert.deepEqual(entry.calibrations,{...labels});
  result.saved=exported;
  return voices;
 }

 await page.goto(url);
 await openEngineLab();await savedCount(0);
 await page.screenshot({path:out+'/ab-773x601.png'});
 let notes=1;
 await compare('mono',null,'Clearer body; <test> remains text.',notes);
 if(candidatePair){
  // Same engine on both sides: only the candidate's refinement may differ.
  const {A,B}=await compare(combustionVoice,candidatePair,'Candidate pair note.',++notes);
  assert.equal(A.engine,combustionVoice);assert.equal(B.engine,combustionVoice);assert.notDeepEqual(A,B);
  await page.screenshot({path:out+'/candidate-773x601.png'});
 } else console.log('No candidate pair in this source; pair check skipped');

 result.moduleURLs = await page.evaluate(()=>window.qa.modules);
 if (process.env.QA_INLINE) for (const name of ['procedural-processor.js',...(candidatePair?['combustion-processor.js']:[])]) {
  const bytes = await fs.readFile(join(dirname(process.env.QA_INLINE), name));
  const identity = createHash('sha256').update(bytes).digest('hex').slice(0,16);
  assert.ok(result.moduleURLs.some(url => new URL(url).pathname.endsWith('/'+name) && new URL(url).searchParams.get('v') === identity),`${name} is not the packaged processor`);
 }
 result.peaks=await page.evaluate(()=>({voices:window.qa.peakVoices,loops:window.qa.peakLoops}));
 assert.equal(result.peaks.voices,1);assert.equal(result.peaks.loops,Math.max(...result.takes.map(take=>take.sounding.loops)));
 assert.ok(!await page.evaluate(()=>window.qa.processorError));

 // Saved notes survive a reload; an unsaved draft stays with its own engine.
 await page.reload();await openEngineLab();await savedCount(notes);
 assert.ok((await history.textContent()).includes('Clearer body; <test> remains text.'));
 await noteField.fill('Keep this draft');await chooseEngine(combustionVoice);assert.equal(await noteField.inputValue(),'');
 await chooseEngine('mono');assert.equal(await noteField.inputValue(),'Keep this draft');

 // Full storage is reported and the written note stays.
 await chooseB();
 await page.evaluate(key=>{const native=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(k===key)throw new Error('quota');return native.call(this,k,v);};},comparison.COMPARISON_STORAGE_KEY);
 await saveButton.click();await page.getByText('Could not save locally. Keep your note and try again.',{exact:true}).waitFor();
 assert.equal(await noteField.inputValue(),'Keep this draft');await savedCount(notes);

 // A hidden page stops the take and does not resume it.
 await page.getByRole('button',{name:/^PLAY B · /}).click();await reach('B',2,30000);
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{get:()=> 'hidden',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
 await status('Replay stopped while hidden. Play A or B to restart.');
 await page.evaluate(()=>{Object.defineProperty(document,'visibilityState',{get:()=> 'visible',configurable:true});document.dispatchEvent(new Event('visibilitychange'));});
 await page.waitForTimeout(500);assert.ok(await stopButton.isDisabled());
 assert.deepEqual(await live(),{contexts:1,voices:0,loops:0});

 for(const [width,height] of [[773,601],[956,440]]){await page.setViewportSize({width,height});await page.screenshot({path:out+`/notes-${width}x${height}.png`});result.screens.push({width,height});}
 assert.deepEqual(result.errors,[]);assert.deepEqual(result.mail,[]);assert.ok(!await page.evaluate(()=>window.qa.processorError));result.pass=true;
 await fs.writeFile(out+'/evidence.json',JSON.stringify(result,null,2));console.log('A/B LAB PASS',out);
} catch(error) {
 result.pass=false; result.failure=String(error.message);
 await fs.writeFile(out+'/evidence.json',JSON.stringify(result,null,2));
 if(page) await page.screenshot({path:out+'/failure.png'}).catch(()=>{});
 throw error;
} finally {await browser.close();}
