import test from 'node:test';
import assert from 'node:assert/strict';
import {validatePayload,getMutationTimestamp} from '../../js/payload-validation.js';
import {createVault,PayloadValidationError} from '../../js/core/vault-factory.js';
import {createSync} from '../../js/core/sync-factory.js';
import {encryptJSON} from '../../js/core/crypto.js';
function storage(){
 const m=new Map();
 return {get length(){return m.size},key:i=>[...m.keys()][i]??null,getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k),snapshot:()=>JSON.stringify([...m])};
}
globalThis.localStorage=storage();
const {app}=await import('../../js/app.js');
const pw='synthetic games password';
const old=()=>({schema:1,games:[{id:'synthetic-game',title:'Synthetic title',section:'retro',group:'Overig',platforms:['NES'],status:'done',rating:4,finished:'2024-01-01',createdAt:1,updatedAt:2}]});
const wrong=()=>({schema:5,dagen:[],contracten:[]});
const make=(s,p,validator)=>createVault({storagePrefix:p,kdfIterations:100000,storage:s,validatePayload:validator});

test('WP6.2: schema1–9, startlijst, minimale tombstones en oudere optionele velden blijven geldig',()=>{
 assert.equal(validatePayload(app.initialData()),true);
 for(let schema=1;schema<=9;schema++){
   const d={...old(),schema};d.games.push({id:'removed',deleted:true,updatedAt:3});
   assert.equal(validatePayload(d),true);
   assert.equal(validatePayload(app.migrate(structuredClone(d))),true);
 }
});
test('WP6.2: vreemde payload, dubbele IDs, ongeldige recordvormen geweigerd',()=>{
 for(const data of [null,[],{},wrong(),{...old(),schema:'1'},{...old(),games:[...old().games,...old().games]},{...old(),games:[{...old().games[0],platforms:'NES'}]},{...old(),gameInfo:[{id:'x',updatedAt:-1}]},{...old(),gameInfo:{}}]){
  assert.equal(validatePayload(data),false);
 }
});
test('WP6.2: mutatietijd negeert seed en administratieve tijden, behoudt echte metadata en tombstones',()=>{
 assert.equal(getMutationTimestamp({games:[{updatedAt:1}],__pwaSync:{updatedAt:99}}),null);
 assert.equal(getMutationTimestamp({games:[{updatedAt:2}],gameInfo:[{updatedAt:3,deleted:true}]}),3);
});
test('WP6.2 EA06: oude versleutelde kluis opent, migreert en weigert vreemde restore zonder mutatie',async()=>{
 const s=storage(),legacy=make(s,'games-legacy');await legacy.create(pw,old());await legacy.flush();const original=s.getItem(legacy.KEYS.vault);await legacy.dispose();
 const v=make(s,'games-legacy',validatePayload),bad=make(storage(),'games-wrong');
 try{
  await assert.rejects(v.unlockWithPassword('wrong password'));assert.equal(s.getItem(v.KEYS.vault),original);
  await v.unlockWithPassword(pw);assert.deepEqual(v.getData(),old());
  await v.setData(app.migrate(v.getData()));await v.flush();
  assert.equal(v.getData().schema,9);assert.equal(v.getData().games[0].rating,80);
  const before=s.snapshot(),rev=v.getRevision();
  await assert.rejects(v.setData(wrong()),PayloadValidationError);
  await bad.create(pw,wrong());await bad.flush();
  await assert.rejects(v.restoreBackup(bad.getEnvelope(),pw),PayloadValidationError);
  assert.equal(s.snapshot(),before);assert.equal(v.getRevision(),rev);
  v.lock();await v.unlockWithPassword(pw);assert.equal(v.getData().games[0].title,'Synthetic title');
 }finally{await bad.dispose();await v.dispose()}
});
test('WP6.2 EA06: vreemde bestaande kluis blijft locked en versleutelde recovery bewaart bytes',async()=>{
 const s=storage(),legacy=make(s,'games-recovery');await legacy.create(pw,wrong());await legacy.flush();const envelope=legacy.getEnvelope();await legacy.dispose();
 const v=make(s,'games-recovery',validatePayload);
 try{
  const before=s.snapshot(),rev=v.getRevision();await assert.rejects(v.unlockWithPassword(pw),PayloadValidationError);
  await assert.rejects(v.exportInvalidLocalEnvelope('wrong'));
  assert.deepEqual(await v.exportInvalidLocalEnvelope(pw),envelope);
  assert.equal(s.snapshot(),before);assert.equal(v.getRevision(),rev);assert.equal(v.isUnlocked(),false);
 }finally{await v.dispose()}
});
test('WP6.2 EA06: gemockte sync weigert verkeerde app vóór PUT, daarna geldig samenvoegen',async()=>{
 const s=storage(),v=make(s,'games-sync',validatePayload),originalFetch=globalThis.fetch;
 try{
  await v.create(pw,app.migrate(old()));await v.flush();
  const env=v.getEnvelope();let remote={...env,payload:await encryptJSON(wrong(),v.getDataKey())};let puts=0;
  globalThis.fetch=async (_url,opts)=>{
   if(opts.method==='PUT'){puts++;return Response.json({content:{sha:'new-sha'}})}
   return Response.json({sha:'remote-sha',encoding:'base64',content:Buffer.from(JSON.stringify(remote)).toString('base64')});
  };
  const sync=createSync({vault:v,appName:'Synthetic games'});
  const opts={settings:{owner:'fixture',repo:'fixture',branch:'main',path:'games.json',token:'synthetic'},merge:app.merge,migrate:app.migrate,schemaVersion:9};
  const before=s.snapshot(),rev=v.getRevision();
  await assert.rejects(sync.syncNow(opts),PayloadValidationError);assert.equal(puts,0);assert.equal(s.snapshot(),before);assert.equal(v.getRevision(),rev);
  remote=env;assert.equal(await sync.syncNow(opts),'merged');assert.equal(puts,1);assert.equal(v.getData().games[0].rating,80);
 }finally{globalThis.fetch=originalFetch;await v.dispose()}
});
