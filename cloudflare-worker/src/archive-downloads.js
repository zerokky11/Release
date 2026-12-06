// Only historical, public KKY download URLs. No policy bindings or user-supplied origin.
const legacy = /^\/(?:official\/|test\/)?KKY_Tool_Revit\([0-9,]+\)_v[0-9][A-Za-z0-9._-]*\.(?:exe|zip)$/;
const old3 = /^\/Release\/kky-tool-3\/(?:official\/familyoptional\/)?KKY_Tool_Revit_3\(2019,21,23,25,27\)_v3[0-9._A-Za-z-]*\.(?:exe|zip)$/;
export const isArchived = path => legacy.test(path) || old3.test(path);
export async function archive(request, upstream = fetch) {
  const url = new URL(request.url);
  let path;
  try { path = decodeURIComponent(url.pathname); } catch { return new Response(null, {status:404}); }
  if (url.origin !== 'https://update.zerokky.com' || !isArchived(path)) return new Response(null, {status:404});
  if (!['GET', 'HEAD'].includes(request.method)) return new Response(null, {status:405, headers:{Allow:'GET, HEAD'}});
  const headers = new Headers({'Accept-Encoding':'identity'});
  for (const key of ['Range','If-Range','If-None-Match','If-Modified-Since']) {
    if (request.headers.has(key)) headers.set(key, request.headers.get(key));
  }
  const dest = 'https://raw.githubusercontent.com/zerokky11/Release/main' + path.split('/').map(encodeURIComponent).join('/');
  const rev = url.searchParams.get('rev');
  const target = new URL(dest);
  if (rev && /^[\w.-]{1,80}$/.test(rev)) target.searchParams.set('rev',rev);
  let res;
  try {
    // Workers supports manual redirects; never follow an unexpected raw-file redirect.
    res = await upstream(target, {method:request.method, headers, redirect:'manual'});
  } catch {
    return new Response(null,{status:502,headers:{'Cache-Control':'no-store'}});
  }
  if (![200,206,304,416].includes(res.status)) return new Response(null,{status:res.status===404?404:502, headers:{'Cache-Control':'no-store'}});
  const out = new Headers({'X-KKY-Download':'archive-v1','X-Content-Type-Options':'nosniff','Cache-Control':'no-cache, no-transform'});
  for (const key of ['Content-Length','Content-Range','Accept-Ranges','ETag','Last-Modified']) {
    if (res.headers.has(key)) out.set(key,res.headers.get(key));
  }
  if ([200,206].includes(res.status)) {
    if (!['application/octet-stream','application/zip','application/x-zip-compressed','application/x-msdownload'].includes((res.headers.get('Content-Type')||'').split(';')[0].trim())) return new Response(null,{status:502});
    out.set('Content-Type',path.endsWith('.zip')?'application/zip':'application/octet-stream');
    out.set('Content-Disposition', 'attachment; filename="'+path.split('/').pop()+'"');
  }
  return new Response(request.method==='HEAD'||res.status===304?null:res.body,{status:res.status,headers:out,encodeBody:'manual'});
}
export default {fetch(request) { return archive(request); }};
