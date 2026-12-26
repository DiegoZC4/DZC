// node test_offline.cjs /path/to/full-pack full   OR   node test_offline.cjs live
const {firefox,chromium} = require('playwright');
const fs = require('node:fs'), path = require('node:path'), http = require('node:http');
const assert = require('node:assert/strict');
const live = process.argv[2] === 'live', full = live || process.argv[3] === 'full';
const root = process.argv[2];
let generation = '1', broken = false, calls = [];
function handler(req,res) {
  const rel = req.url.split('?')[0].replace(/^\/transcripts\//,'') || 'index.html';
  const pack = full ? root : path.join(root,generation);
  let file, type = 'application/octet-stream';
  if (rel === 'api.php') {
    res.writeHead(200,{'Content-Type':'application/json'});
    res.end(JSON.stringify({ok:true,channels:[],results:[]}));
    return;
  }
  if (['index.html','offline.js','offline-query.js','offline-sw.js'].includes(rel)) {
    file = path.join(__dirname,rel);
    type = rel.endsWith('html') ? 'text/html' : 'application/javascript';
  } else if (rel==='offline-catalog.json') {
    file = path.join(pack,'manifest.json');
    type = 'application/json';
  } else if (/^offline-text\/[a-f0-9]{64}\.bin$/.test(rel)) {
    calls.push(path.basename(rel,'.bin'));
    if (broken) {res.end('short');return;}
    file = path.join(pack,path.basename(rel));
  }
  if (!file || !fs.existsSync(file)) { res.writeHead(404);res.end();return; }
  res.writeHead(200,{'Content-Type':type,'Cache-Control':'no-store'});
  fs.createReadStream(file).pipe(res);
}

async function run(engine,url) {
  calls=[]; generation='1'; broken=false;
  const browser = await engine.launch({headless:true});
  try {
    const ctx = await browser.newContext({viewport:{width:360,height:760},hasTouch:true});
    const page = await ctx.newPage(), errors = [];
    await page.addInitScript(()=>{
      window.connectionChanges=[];
      for(const type of ['online','offline']) addEventListener(type,()=>window.connectionChanges.push(type));
    });
    page.setDefaultTimeout(14000);
    page.on('pageerror',err=>{console.error('pageerror',err);errors.push(err.message);});
    let count = 0;
    page.on('request',r=>{if (r.url().includes('offline-text/')) count++;});
    const usage = () => page.evaluate(async()=> (await navigator.storage.estimate()).usage);
    await page.goto(url);
    await page.waitForSelector('#saveToggle');
    const before = await usage();
    assert.equal(count,0);
    assert.equal(await page.evaluate(()=>localStorage.getItem('transcripts:auto:v1')),null);
    await page.click('#saveToggle');
    await page.waitForSelector('#saveAction:enabled');
    assert.equal(count,0);
    assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
    await page.click('#saveAction');
    const waitDone=()=>page.waitForFunction(()=>document.querySelector('#saveStatus').textContent.includes('saved ·') ||
      (!document.querySelector('#saveCheck').hidden && !document.querySelector('#saveStatus').textContent.startsWith('Waiting')),null,{timeout:200000});
    await waitDone();
    const label=await page.textContent('#saveStatus');
    assert.match(label,/saved ·/);
    const total=await usage();
    console.log(engine.name(),label,{before,total,requests:count,usageDelta:total-before});
    assert(count>0);
    await page.click('#savePanel form button');
    await page.waitForFunction(()=>!!navigator.serviceWorker.controller);
    await ctx.setOffline(true);
    await page.goto('about:blank');
    await page.goto(url);
    await page.waitForFunction(()=>document.getElementById('meta').textContent.includes('recordings'));
    const perform=async (phrase,title='')=>{
      await page.fill('#queryInput',phrase);
      await page.fill('#titleInput',title);
      await page.click('#searchForm .primary');
      await page.waitForFunction(()=>document.querySelector('#meta').textContent.includes('offline copy'));
      return page.locator('.result').count();
    };
    const query=full?'Bayesian':'least favorite';
    assert(await perform(query)>0);
    if (!full) assert.match(await page.locator('.time').first().getAttribute('href'),/t=125s/);
    await page.locator('.read-saved').first().click();
    await page.waitForSelector('#fullText mark');
    assert.equal((await page.textContent('#fullText mark')).toLowerCase(),query.toLowerCase());
    assert((await page.textContent('#fullText')).length>30);
    await page.click('#textPanel form button');
    if (full) {
      for (const [q,title] of [['','quantum'],['artificial intelligence OR quantum mechanics',''],['diminished','']]) {
        assert(await perform(q,title)>0,q||title);
      }
      const audit=await page.evaluate(async()=>{
        const result=[];
        for(const key of ['mrgirl','yarvin','barry-harris','youtube']){
          const c=channelRows.find(v=>v.corpus===key);
          const a=await savedTranscripts.query('./api.php?title_filter=&channels[]='+encodeURIComponent(c.channel));
          const first=a.results[0];
          const item=await savedTranscripts.query('',null,first.recording_id);
          result.push([key,item.text.length]);
        }
        return result;
      });
      assert(audit.every(([,size])=>size>0));
      console.log('First transcript sizes:',audit);
      if (await page.evaluate(() => channelRows.some(v => v.corpus === 'jonathan-blow'))) {
        for (const [phrase,fragment] of [
          ['the air. Yeah. Which you know, of','#ch=4&t=0:58:43.532'],
          ['He knows she tried to be','#ch=15&q=l3l.7t.r40v8t'],
          ['immediate, and tangible. Its approach to understanding','#ch=26&t=0:00:32.250'],
          ["A bit cold. But there's a fluttering",'#ch=12&t=0:03:53.927']
        ]) {
          const results=await page.evaluate(async q=>{
            const data=await savedTranscripts.query('./api.php?channels[]=Jonathan+Blow&q='+encodeURIComponent(q));
            return data.results.map(row=>row.url);
          },phrase);
          assert(results.some(url=>url.startsWith('https://diegozc.com/audiobooks/?book=') && url.endsWith(fragment)),fragment);
        }
        console.log('PASS offline game links and text appendix');
      }
    } else {
      assert.equal(await perform('','cafe'),1);
      assert.equal(await perform('diminished OR beautiful'),2);
      assert.equal(await perform('quantum'),1);
      const old=calls.slice();
      generation='2';broken=true;
      console.log('before reconnect',await page.evaluate(()=>[navigator.onLine, document.hidden, localStorage.getItem('transcripts:auto:v1'),document.querySelector('#saveStatus').textContent]));
      await ctx.setOffline(false);
      await page.waitForTimeout(800);
      console.log('reconnect',calls.length-old.length,await page.evaluate(()=>[navigator.onLine,connectionChanges,document.querySelector('#saveStatus').textContent]));
      await page.waitForFunction(()=>document.querySelector('#saveStatus').textContent.includes('Incomplete transfer'));
      assert.equal(await page.textContent('#saveToggle'),'Saved');
      await ctx.setOffline(true);
      assert.equal(await perform('quantum'),1);
      assert.equal(await perform('particle'),0);
      broken=false;calls=[];
      await ctx.setOffline(false);
      await page.waitForFunction(()=>document.querySelector('#saveStatus').textContent.includes('5 saved'));
      assert(calls.length && !calls.some(x=>old.includes(x)));
      console.log('changed parts fetched:',calls.length,'unchanged fetched: 0');
      await ctx.setOffline(true);
      assert.equal(await perform('quantum'),0);
      assert.equal(await perform('particle'),1);
      assert.equal(await perform('telescope'),1);
      assert.match(await page.locator('.time').first().getAttribute('href'),/t=12s/);
    }
    await page.click('#saveToggle');
    await page.click('#saveRemove');
    await page.waitForFunction(()=>document.querySelector('#saveStatus').textContent.includes('removed'));
    assert(!await page.evaluate(()=>caches.has('dzc-transcript-data-v1')));
    assert.equal(errors.length,0);
    console.log('PASS',engine.name(),'cold offline reopen, filters, OR, reading, removal');
  } finally { await browser.close(); }
}

(async()=>{
  let url='https://diegozc.com/transcripts/', server;
  if (!live) {
    server=http.createServer(handler);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    url='http://127.0.0.1:'+server.address().port+'/transcripts/';
  }
  try {
    await run(firefox,url);
    if (!full) await run(chromium,url);
  } finally { server?.close(); }
})().catch(e=>{console.error(e);process.exitCode=1;});
