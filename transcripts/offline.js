'use strict';
const savedTranscripts = (() => {
  const pref = 'transcripts:auto:v1', revision = 'transcripts:revision:v1';
  const name = 'dzc-transcript-data-v1', lock = 'transcripts:sync:v1';
  const byId = id => document.getElementById(id);
  const panel = byId('savePanel'), toggle = byId('saveToggle'), status = byId('saveStatus');
  const action = byId('saveAction'), remove = byId('saveRemove');
  const bytes = n => (n / 1e6).toFixed(1) + ' MB';
  const locationFor = key => './saved/' + key;
  const supported = window.isSecureContext && 'caches' in window && 'serviceWorker' in navigator &&
    'locks' in navigator && 'DecompressionStream' in window && 'Worker' in window;
  let worker, seq = 0, abort, lastCheck = 0, saving = false, listed = false;
  let retry, retryDelay = 3000;
  async function digest(buffer) {
    const sum = new Uint8Array(await crypto.subtle.digest('SHA-256',buffer));
    return Array.from(sum,b=>b.toString(16).padStart(2,'0')).join('');
  }
  function get(key) {
    try { return localStorage.getItem(key); } catch (_) { return null; }
  }
  const enabled = () => get(pref) === 'on';
  const ready = () => !!get(revision);
  function stopWorker() {
    worker?.terminate();
    worker = null;
    for (const {reject} of requests.values()) reject(new DOMException('Cancelled','AbortError'));
    requests.clear();
  }
  const requests = new Map();
  function query(url, signal, read) {
    if (!worker) {
      worker = new Worker('./offline-query.js');
      worker.onmessage = ({data:{id, payload, error}}) => {
        const job = requests.get(id);
        if (!job) return;
        requests.delete(id);
        if (error) job.reject(Error(error));
        else job.resolve(payload);
      };
      worker.onerror = () => {
        for (const {reject} of requests.values()) reject(Error('Offline search unavailable. Try reconnecting.'));
        stopWorker();
      };
    }
    return new Promise((resolve,reject) => {
      const id = ++seq;
      signal?.throwIfAborted();
      signal?.addEventListener('abort', () => {
        if (requests.delete(id)) {
          worker?.postMessage({cancel:id});
          reject(new DOMException('Cancelled','AbortError'));
        }
      }, {once:true});
      requests.set(id, {resolve, reject});
      worker.postMessage({id, url, read});
    });
  }

  function render(message) {
    toggle.textContent = saving ? 'Saving…' : ready() ? 'Saved' : 'Offline';
    action.textContent = enabled() ? 'Pause updates' : get(pref) ? 'Resume' : 'Save & keep updated';
    action.disabled = !get(pref) && !listed;
    byId('saveCheck').hidden = !enabled() || saving;
    remove.hidden = !get(pref);
    status.textContent = message || (ready() ? 'Available offline' : 'Text, search and timestamps only.');
  }

  async function remote(part, signal) {
    const response = await fetch(part ? './offline-text/' + part + '.bin' : './offline-catalog.json', {
      credentials:'omit',cache:'no-store',redirect:'error',
      signal:AbortSignal.any([signal, AbortSignal.timeout(60000)])
    });
    if (!response.ok) throw Error('Offline pack unavailable.');
    return response;
  }

  async function load(signal) {
    const source = await (await remote(null,signal)).arrayBuffer();
    const manifest = JSON.parse(new TextDecoder().decode(source));
    manifest.revision = await digest(source);
    const list = Object.values(manifest.parts);
    if (manifest.version !== 1 || !manifest.parts.catalog || !manifest.documents ||
        list.some(([key,size]) => !/^[0-9a-f]{64}$/.test(key) || !Number.isSafeInteger(size) || size <= 0) ||
        list.reduce((total,[,size])=>total+size,0) !== manifest.bytes) throw Error('Invalid offline pack.');
    listed = true;
    return manifest;
  }

  async function synchronize(signal) {
    const manifest = await load(signal);
    const cache = await caches.open(name);
    const previous = await (await cache.match(locationFor('active')))?.json();
    if (previous && Date.parse(previous.built) > Date.parse(manifest.built)) throw Error('Waiting for a newer snapshot.');
    const keys = async () => (await cache.keys()).map(req => req.url.split('/').pop());
    const existing = new Set(await keys());
    const parts = new Map(Object.values(manifest.parts));
    const need = [...parts].filter(([key]) => !existing.has(key));
    let progress = manifest.bytes - need.reduce((s,[,n]) => s+n,0);
    const update = () => render(bytes(progress) + ' / ' + bytes(manifest.bytes));
    update();
    async function saveParts() {
      while (need.length && enabled()) {
        signal.throwIfAborted();
        const [key,size] = need.shift();
        const data = await (await remote(key,signal)).arrayBuffer();
        if (data.byteLength !== size || await digest(data) !== key) throw Error('Incomplete transfer. Retry to resume.');
        signal.throwIfAborted();
        await cache.put(locationFor(key), new Response(data));
        progress += size;
        update();
      }
    }
    const jobs = [saveParts(),saveParts(),saveParts()];
    try { await Promise.all(jobs); }
    catch (err) {
      abort.abort();
      await Promise.allSettled(jobs);
      throw err;
    }
    signal.throwIfAborted();
    if (!enabled()) return;
    // The only commit point. Keep the old snapshot searchable until this succeeds.
    await cache.put(locationFor('active'), Response.json(manifest));
    const next = manifest.revision;
    const changed = next !== get(revision);
    localStorage.setItem(revision,next);
    for (const key of existing) {
      if (key !== 'active' && !parts.has(key)) await cache.delete(locationFor(key));
    }
    if (changed) {
      stopWorker();
      document.body.classList.add('saved-ready');
      if (typeof loadChannels === 'function') loadChannels();
    }
    return manifest.documents.toLocaleString() + ' saved · ' + bytes(manifest.bytes);
  }

  function later() {
    clearTimeout(retry);
    retry = setTimeout(() => { if (!document.hidden) sync(); }, retryDelay);
    retryDelay = Math.min(retryDelay * 2, 300000);
    lastCheck = 0;
  }

  async function sync() {
    if (!enabled() || saving) return;
    if (!navigator.onLine) { later(); return; }
    await navigator.locks.request(lock, {ifAvailable:true}, async acquired => {
      if (!acquired || !enabled()) return;
      clearTimeout(retry);
      saving = true;
      lastCheck = Date.now();
      abort = new AbortController();
      render('Checking for changes…');
      let message;
      try {
        await navigator.serviceWorker.register('./offline-sw.js', {scope:'./',updateViaCache:'none'});
        await navigator.serviceWorker.ready;
        message = await synchronize(abort.signal);
        retryDelay = 3000;
      } catch (e) {
        message = e.name === 'QuotaExceededError' ? 'Not enough browser storage.' :
          e.name === 'AbortError' ? 'Paused' : e.message;
        // Losing the route to the server need not change navigator.onLine.
        if (enabled() && !['AbortError','QuotaExceededError'].includes(e.name)) {
          later();
        }
      } finally {
        saving = false;
        abort = null;
        render(enabled() ? message : 'Paused');
      }
    });
  }

  async function erase() {
    localStorage.removeItem(pref);
    clearTimeout(retry);
    localStorage.removeItem(revision);
    abort?.abort();
    stopWorker();
    document.body.classList.remove('saved-ready');
    await navigator.locks.request(lock, async () => {
      if (get(pref)) return;
      await caches.delete(name);
      const reg = await navigator.serviceWorker.getRegistration('./');
      if (reg?.active?.scriptURL === new URL('./offline-sw.js',location).href) await reg.unregister();
      await caches.delete('dzc-transcripts-shell-v1');
    });
    render('Offline copy removed.');
  }

  function start() {
    if (!supported) return;
    toggle.hidden = false;
    document.body.classList.toggle('saved-ready',ready());
    toggle.onclick = async () => {
      if (!saving) render();
      panel.showModal();
      if (!saving && navigator.onLine) {
        try {
          const pack = await load(new AbortController().signal);
          if (!saving) render(pack.documents.toLocaleString() + ' transcripts · ' + bytes(pack.bytes));
        } catch (e) { if (!saving) render(e.message); }
      }
    };
    action.onclick = () => {
      if (enabled()) {
        localStorage.setItem(pref,'paused');
        clearTimeout(retry);
        abort?.abort();
        render('Paused');
      } else {
        localStorage.setItem(pref,'on');
        render('Waiting for a connection…');
        sync();
      }
    };
    remove.onclick = erase;
    byId('saveCheck').onclick = () => sync();
    addEventListener('storage', e => {
      if (e.key === pref && !enabled()) abort?.abort();
      if (e.key === revision) {
        stopWorker();
        document.body.classList.toggle('saved-ready',ready());
      }
      if (e.key === revision || e.key === pref) render();
    });
    addEventListener('online', sync);
    addEventListener('pageshow', e => { if (e.persisted && Date.now()-lastCheck > 60000) sync(); });
    document.addEventListener('visibilitychange', () => {
      if (!document.hidden && Date.now()-lastCheck > 60000) sync();
    });
    render();
    sync();
  }

  function attach(container, item) {
    if (['Source link','Title only','Silent recording','No speech detected'].includes(item.transcript_origin)) return;
    const button = document.createElement('button');
    button.className = 'read-saved';
    button.type = 'button';
    button.textContent = 'Read transcript';
    button.onclick = async () => {
      const dialog = byId('textPanel'), text = byId('fullText');
      byId('textTitle').textContent = item.title;
      text.textContent = 'Opening…';
      dialog.showModal();
      try {
        const doc = await query('',null,item.recording_id || item.youtube_id);
        if (!dialog.open) return;
        const chars = Array.from(doc.text);
        const matched = item.snippet_parts?.find(p => p.match)?.text;
        const context = item.snippet?.replace(/^…|…$/g,'') || '';
        const offset = context && doc.text.includes(context) && context.includes(matched) ?
          doc.text.indexOf(context) + context.indexOf(matched) : doc.text.indexOf(matched);
        const pos = item.hit ?? (offset < 0 ? 0 : Array.from(doc.text.slice(0,offset)).length);
        text.scrollTop = 0;
        if (!matched) text.textContent = doc.text;
        else {
          const mark = document.createElement('mark');
          const end = pos + Array.from(matched).length;
          mark.textContent = chars.slice(pos,end).join('');
          text.replaceChildren(chars.slice(0,pos).join(''),mark,chars.slice(end).join(''));
          mark.scrollIntoView({block:'center'});
        }
      } catch (e) { text.textContent=e.message; }
    };
    container.append(button);
  }
  return {start,ready,query,attach,revision:()=>get(revision)};
})();
