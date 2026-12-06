import {strict as assert} from 'node:assert';
import test from 'node:test';
import {archive, isArchived} from '../src/archive-downloads.js';

const origin='https://update.zerokky.com';
const legacy='/official/KKY_Tool_Revit(2019,21,23,25,27)_v2.37.exe';
const oldZip='/Release/kky-tool-3/KKY_Tool_Revit_3(2019,21,23,25,27)_v3.1.8.zip';
test('preserves only historical KKY path families',()=>{
  for(const p of [legacy,oldZip,legacy.replace('/official/','/test/'),legacy.replace('/official/','/').replace('.exe','.zip'),oldZip.replace('3/KKY','3/official/familyoptional/KKY').replace('.zip','.exe')]) assert.ok(isArchived(p),p);
  for(const p of ['/Release/kky-tool-3/latest.json',oldZip.replace('3/KKY','3/packages/KKY'),oldZip.replace('3/KKY','3/official/KKY'),'/family-browser/bootstrap.json','/api/usage/events',legacy+'/x']) assert.equal(isArchived(p),false,p);
});
test('HEAD stays binary and forwards no user credentials or unrelated query',async()=>{
  let seen=false;
  const r=await archive(new Request(origin+legacy+'?rev=abc&unrelated=yes',{method:'HEAD',headers:{Authorization:'test',Cookie:'test=1'}}),(url,init)=>{
    seen=true; assert.equal(init.redirect,'manual');assert.equal(url.hostname,'raw.githubusercontent.com');assert.equal(decodeURIComponent(url.pathname),'/zerokky11/Release/main'+legacy);
    assert.equal(url.search,'?rev=abc');assert.equal(init.method,'HEAD');assert.equal(init.headers.has('Authorization')||init.headers.has('Cookie'),false);
    return new Response(null,{headers:{'Content-Type':'application/octet-stream','Content-Length':'200'}});
  });
  assert.ok(seen);assert.equal(r.status,200);assert.equal(r.headers.get('Content-Length'),'200');assert.equal(r.headers.get('X-KKY-Download'),'archive-v1');assert.equal(r.body,null);
});
test('range downloads retain status, original bytes and content-range',async()=>{
  const r=await archive(new Request(origin+oldZip,{headers:{Range:'bytes=0-2'}}),(_,init)=>{
    assert.equal(init.headers.get('Range'),'bytes=0-2');return new Response(new Uint8Array([0,2,255]),{status:206,headers:{'Content-Type':'application/zip','Content-Range':'bytes 0-2/123'}});
  });
  assert.equal(r.status,206);assert.equal(r.headers.get('Content-Range'),'bytes 0-2/123');assert.deepEqual(new Uint8Array(await r.arrayBuffer()),new Uint8Array([0,2,255]));
});
test('returns errors without serving HTML as an installer',async()=>{
  const call=(r,response)=>archive(new Request(r),()=>response);
  assert.equal((await call(origin+legacy,new Response('login',{headers:{'Content-Type':'text/html'}}))).status,502);
  assert.equal((await call(origin+legacy,new Response(null,{status:404}))).status,404);
  assert.equal((await call(origin+legacy,new Response(null,{status:302,headers:{Location:'https://example.com/'}}))).status,502);
  assert.equal((await archive(new Request(origin+legacy),()=>{throw Error('upstream offline')})).status,502);
  assert.equal((await call(origin+legacy,new Response(null,{status:304}))).status,304);
  assert.equal((await call('https://example.com'+legacy,null)).status,404);
  assert.equal((await archive(new Request(origin+legacy,{method:'PUT'}),()=>assert.fail())).status,405);
});
