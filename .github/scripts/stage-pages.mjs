import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {copyFileSync, existsSync, mkdirSync, readdirSync, statSync} from 'node:fs';
import {dirname, join, resolve, sep} from 'node:path';
import {isArchived} from '../../cloudflare-worker/src/archive-downloads.js';

const [out, mode] = process.argv.slice(2);
assert(out && ['--local','--live'].includes(mode),'Usage: node .github/scripts/stage-pages.mjs EMPTY_DIR --local|--live');
const root = process.cwd(), dest = resolve(out);
assert(dest!==root && !root.startsWith(dest+sep) && (!existsSync(dest)||readdirSync(dest).length===0),'Expected an empty dedicated output directory');
const git = (...args) => execFileSync('git',['-c','core.quotePath=false',...args],{encoding:'utf8'});
const records=git('ls-tree','-r','-z','HEAD').split('\0').filter(Boolean);
const official=/^\/Release\/kky-tool-3\/official\/KKY_Tool_Revit_3\(2019,21,23,25,27\)_v3(?:\.\d+){1,2}(?:_[a-zA-Z0-9-]+)?\.exe$/;
const staged=new Set(), downloads=[];
let bytes=0;
for (const record of records) {
  const [meta, path]=record.split('\t');
  if (/^(?:\.github\/|cloudflare-worker\/|\.gitignore$)/.test(path)) continue;
  assert(/^100(?:644|755) blob /.test(meta),`Not a regular tracked file: ${path}`);
  const url='/'+path;
  const marker=isArchived(url)?'archive-v1':official.test(url)?'full-v1':null;
  if (marker) {downloads.push({url,marker});continue;}
  if (/\.(?:exe|zip)$/i.test(path)) assert(path.startsWith('Release/family-browser/'),`No verified download route for ${path}`);
  const size=statSync(path).size;
  bytes+=size; assert(bytes<256*1024*1024,'Pages content exceeds the 256 MiB guard');
  mkdirSync(dirname(join(dest,path)),{recursive:true});copyFileSync(path,join(dest,path));staged.add(path);
}
for (const required of ['CNAME','index.html','Release/kky-tool-3/latest.json','Release/kky-tool-3/release-history.json','Manual/link-manager.html','updates/kky-tool.html','latest.json','family-browser/index.html','kky-tool/index.html']) assert(staged.has(required),`Missing ${required}`);
assert(downloads.length>0,'No binary routes found');
if (mode==='--live') {
  let next=0;
  async function check() {
    while(next<downloads.length){
      const {url,marker}=downloads[next++];
      const target='https://update.zerokky.com'+url.split('/').map(encodeURIComponent).join('/');
      let error;
      for(let attempt=0;attempt<3;attempt++){
        try{
          const r=await fetch(target,{method:'HEAD',redirect:'error',signal:AbortSignal.timeout(20000)});
          assert(r.status===200 && r.headers.get('X-KKY-Download')===marker,`${url}: HTTP ${r.status}; route=${r.headers.get('X-KKY-Download')}`);
          error=null;break;
        }catch(e){error=e;if(attempt<2) await new Promise(resolve=>setTimeout(resolve,1000*(attempt+1)));}
      }
      if(error)throw error;
    }
  }
  await Promise.all(Array.from({length:4},check));
}
console.log(JSON.stringify({staticFiles:staged.size,staticBytes:bytes,excludedDownloads:downloads.length,liveRoutesVerified:mode==='--live'},null,2));
