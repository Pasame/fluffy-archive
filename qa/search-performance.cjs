'use strict';
// Optional local comparison against the reviewed Git snapshot. The same
// viewport, empty profile and local asset source are used for each visit.
const {execFileSync}=require('node:child_process');
const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
const root=path.join(__dirname,'..');
const ref=process.argv[2];
if (!/^[a-f0-9]{7,40}$/.test(ref || '')) throw Error('node qa/search-performance.cjs <기준 커밋 ID>');
function files(before) {
  const read = name => before ? execFileSync('git',['show',ref+':'+name],{cwd:root,maxBuffer:8*1024*1024}):fs.readFileSync(path.join(root,name));
  const main=read('search/index.html');
  const deps = new Map([['search/index.html',main]]);
  for (const [,asset] of main.toString().matchAll(/(?:src|href)="\.\.\/(site\/[^"?]+\.(?:js|css))[^"]*"/g)) {
    deps.set(asset,read(asset));
  }
  return deps;
}
const mime = {'.html':'text/html; charset=utf-8','.js':'application/javascript; charset=utf-8',
  '.css':'text/css; charset=utf-8','.png':'image/png','.webp':'image/webp','.svg':'image/svg+xml','.woff2':'font/woff2'};
async function sample(browser,deps) {
  const context=await browser.newContext({viewport:{width:390,height:844},locale:'ko-KR'});
  try {
    const page=await context.newPage();
    const errors=[];
    let requests=0;
    page.on('pageerror',err=>errors.push(err.message));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if (url.origin!=='https://test.invalid') return route.abort();
      const name=decodeURIComponent(url.pathname.slice(1));
      const file=path.resolve(root,name);
      if(!file.startsWith(root+path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) return route.fulfill({status:404,body:''});
      if (route.request().resourceType()==='image') requests++;
      return route.fulfill({body:deps.get(name) || fs.readFileSync(file),contentType:mime[path.extname(file)] || 'application/octet-stream'});
    });
    await page.goto('https://test.invalid/search/index.html',{waitUntil:'load'});
    const view=await page.evaluate(async()=>{
      await document.fonts.ready;
      await new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
      const perf=performance.getEntriesByType('navigation')[0];
      return {cards:document.querySelectorAll('[data-entry]').length,
        nodes:document.getElementsByTagName('*').length, images:document.images.length,
        domMs:Math.round(perf.domContentLoadedEventEnd),renderMs:Math.round(performance.now())};
    });
    assert.equal(errors.length,0,errors.join(', '));
    return {...view, imageRequests:requests, htmlBytes:deps.get('search/index.html').length};
  } finally { await context.close(); }
}
(async()=>{
  const versions={before:files(true),after:files(false)};
  const browser=await chromium.launch({executablePath:process.env.PLAYWRIGHT_CHROME_PATH || undefined});
  const samples={before:[],after:[]};
  try {
    for (let i=0;i<6;i++) for(const key of i%2===0 ? ['before','after'] : ['after','before']) {
      const result=await sample(browser,versions[key]);
      if(i) samples[key].push(result);
    }
    const median=values=>Object.fromEntries(Object.keys(values[0]).map(k=>[k,values.map(v=>v[k]).sort((a,b)=>a-b)[2]]));
    const before=median(samples.before), after=median(samples.after);
    console.log({ref,viewport:'390 × 844',samples:5,before,after});
    assert.equal(after.cards,20);
    assert.ok(after.nodes<before.nodes && after.images<before.images);
  } finally {await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1});
