// Query worker: inflate only the index sections and recordings a search needs.
'use strict';
const cacheName = 'dzc-transcript-data-v1';
let current, catalog, editions, titles, latest = 0;
const decoder = new TextDecoder();

async function inflate(blob) {
  const stream = blob.stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

function reader(bytes, cursor = 0) {
  function integer() {
    let n = 0, factor = 1;
    for (;;) {
      if (cursor >= bytes.length || factor > Number.MAX_SAFE_INTEGER) throw Error('Invalid offline data');
      const b = bytes[cursor++];
      n += (b & 127) * factor;
      if (b < 128) return n;
      factor *= 128;
    }
  }
  function take(size = integer()) {
    const data = bytes.subarray(cursor, cursor + size);
    cursor += size;
    if (cursor > bytes.length) throw Error('Incomplete offline data');
    return data;
  }
  return {integer, take, remaining: () => cursor < bytes.length};
}

async function loadCatalog(cache, manifest) {
  const key = manifest.parts.catalog[0];
  if (manifest.revision === current) return;
  const response = await cache.match('./saved/' + key);
  if (!response) throw Error('Offline data missing. Resume the download.');
  catalog = JSON.parse(decoder.decode(await inflate(await response.blob())));
  editions = new Map();
  for (const group of catalog.groups) {
    for (const member of group.members) editions.set(member.key, group);
  }
  titles = undefined;
  current = manifest.revision;
}

function fold(s) {
  return s.normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase().replaceAll('’', "'");
}

async function candidates(terms, part) {
  // Intersect document lists per phrase; verify literal text before returning hits.
  const phrases = terms.map(t => fold(t).match(/[\p{L}\p{N}]+/gu) || []).filter(x => x.length);
  if (!phrases.length) throw Error('Search for at least one word.');
  const wanted = new Map();
  for (const word of phrases.flat()) wanted.set(word, new Set());
  for (const section of new Set([...wanted.keys()].map(w => 'i' + (w.codePointAt(0) % 64)))) {
    const blob = await part(section);
    if (!blob) continue;
    const input = reader(await inflate(blob));
    while (input.remaining()) {
      const key = decoder.decode(input.take()), value = input.take();
      if (!wanted.has(key)) continue;
      const ids = reader(value);
      let i = 0;
      while (ids.remaining()) wanted.get(key).add(i += ids.integer());
    }
  }
  const found = new Set();
  for (const words of phrases) {
    const sets = words.map(w => wanted.get(w)).sort((a,b) => a.size - b.size);
    for (const id of sets[0]) if (sets.every(list => list.has(id))) found.add(id);
  }
  return found;
}

async function documentBody(doc, part) {
  const blob = await part(doc.part);
  const bytes = await inflate(blob.slice(doc.offset, doc.offset + doc.length));
  const length = new DataView(bytes.buffer).getUint32(0, true);
  const text = decoder.decode(bytes.subarray(4, 4 + length));
  const anchors = reader(bytes, length + 4);
  let pos = 0, ms = 0, next = 0, time = 0;
  // Matches and anchors are both ascending. Source offsets count Unicode scalars.
  function timestamp(at) {
    while (pos <= at) {
      time = next;
      if (!anchors.remaining()) { pos = Infinity; break; }
      pos += anchors.integer();
      const delta = anchors.integer();
      if (delta) next = (ms += delta - 1) / 1000;
      else {
        const f = anchors.take(8);
        next = new DataView(f.buffer, f.byteOffset, 8).getFloat64(0, true);
      }
    }
    return time;
  }
  return {text, timestamp};
}

function item(doc, seconds = 0, parts = [], count = 0) {
  const t = Math.floor(seconds), h = Math.floor(t/3600), m = Math.floor(t/60)%60, s = t%60;
  const two = v => String(v).padStart(2,'0');
  const stamp = (h ? h + ':' + two(m) : m) + ':' + two(s);
  const url = new URL(doc.url);
  if (!['http:', 'https:'].includes(url.protocol)) throw Error('Invalid source URL');
  const param = {youtube:'t', odysee:'t', rumble:'start', twitch:'t', substack:'timestamp'}[doc.platform];
  if (param) url.searchParams.set(param, doc.platform === 'twitch' ? h+'h'+m+'m'+s+'s' :
    doc.platform === 'youtube' ? t+'s' : t);
  if (['vimeo','podcast','website','bandcamp'].includes(doc.platform)) url.hash = 't=' + t + (doc.platform === 'vimeo' ? 's' : '');
  if (doc.platform === 'audiobooks') {
    const fragment = new URLSearchParams(url.hash.slice(1));
    const chapter = fragment.get('ch');
    if (fragment.has('q')) {
      const keys = fragment.get('q').split(',');
      url.hash = 'ch=' + chapter + '&q=' + (keys[Math.floor(seconds)] || keys[0]);
    } else {
      const ms = Number(fragment.get('offset')) + Math.round(seconds*1000);
      const time = [Math.floor(ms/3600000), two(Math.floor(ms/60000)%60), two(Math.floor(ms/1000)%60)].join(':');
      url.hash = 'ch=' + chapter + '&t=' + time + '.' + String(ms%1000).padStart(3,'0');
    }
  }
  const group = editions.get(doc.key);
  return {youtube_id:doc.key, recording_id:doc.key, channel:doc.channel, source_channel:doc.source_channel,
    title:doc.title, platform:doc.platform, url:url.href, interview_id:group?.id || doc.key,
    source_versions:group?.members || [], collection:doc.corpus, transcript_origin:doc.transcript_origin,
    timestamp_supported:!!param || doc.platform === 'vimeo' || doc.platform === 'audiobooks', start_seconds:seconds, timestamp:doc.transcript_origin === 'Text only' ? 'Read' : stamp,
    snippet_parts:parts, snippet:parts.map(p=>p.text).join(''), match_count:count};
}

function literal(terms) {
  return new RegExp(terms.map(t => t.replace(/[.*+?^$()|[\]\\]/g,'\\$&')
    .replace(/\s+/gu,'\\s+').replace(/['’]/gu,"['’]")).join('|'),'giu');
}

function* passages(doc, body, pattern) {
  const text = body.text, chars = Array.from(text);
  let group = [], end = 0, prev = 0, at = 0, total = 0;
  function passage() {
    const hit = group[0].at, start = Math.max(0,hit-120), limit = Math.min(chars.length,end+120);
    const parts = [];
    let offset = start;
    if (start) parts.push({text:'…'});
    for (const match of group) {
      if (offset < match.at) parts.push({text:chars.slice(offset,match.at).join('')});
      parts.push({text:match.text,match:true});
      offset = match.end;
    }
    parts.push({text:chars.slice(offset,limit).join('') + (limit<chars.length?'…':'')});
    return {...item(doc,body.timestamp(hit),parts,group.length), hit};
  }
  for (const match of text.matchAll(pattern)) {
    if (++total > 1000) break;
    at += Array.from(text.slice(prev,match.index)).length;
    prev = match.index;
    const stop = at + Array.from(match[0]).length;
    if (group.length && (at-end > 120 || stop-group[0].at > 360)) {
      yield passage();
      group = [];
    }
    group.push({at,text:match[0],end:stop});
    end = stop;
  }
  if (group.length) yield passage();
}

async function query({url,id,read}) {
  const start = performance.now();
  const cache = await caches.open(cacheName);
  const state = await cache.match('./saved/active');
  if (!state) throw Error('Save the transcripts before going offline.');
  const manifest = await state.json();
  await loadCatalog(cache, manifest);
  let last, blob;
  async function part(name) {
    if (name === last) return blob;
    if (!manifest.parts[name]) return null;
    const file = await cache.match('./saved/' + manifest.parts[name][0]);
    if (!file) throw Error('Missing offline data. Resume the download.');
    blob = await file.blob();
    last = name;
    return blob;
  }
  if (read) {
    const doc = catalog.docs.find(d => d.key === read);
    if (!doc) throw Error('This transcript is not in the saved library.');
    return {title:doc.title,text:(await documentBody(doc,part)).text};
  }
  const p = new URL(url, self.location.href).searchParams;
  const {channels,stats} = catalog;
  if (p.get('action') === 'channels') return {channels,stats,manifest:catalog.manifest,offline:true,ok:true};
  const q = p.get('q') || '', title = fold(p.get('title_filter') || '');
  const terms = q.split(/\s+OR\s+|\|/iu).map(t => t.trim().replace(/^"+|"+$/g,'')).filter(Boolean);
  if (q.length > 300 || title.length > 300 || terms.length > 8) throw Error('Use up to eight phrases and 300 characters.');
  const scope = new Set(p.getAll('channels[]')), categories = new Set(p.getAll('categories[]'));
  for (const c of channels) if (categories.has(c.category)) scope.add(c.channel);
  const ids = terms.length ? await candidates(terms,part) : null;
  if (title) titles ??= catalog.docs.map(d => fold(d.title));
  const docs = catalog.docs.filter((d,n) => (!ids || ids.has(n)) && (!title || titles[n].includes(title)) &&
    (!(scope.size || categories.size) || scope.has(d.channel)));
  if (!terms.length) docs.sort((a,b) => a.title.localeCompare(b.title));
  const results = [], limit = Math.max(1,Math.min(200,Number(p.get('limit')) || 60));
  const pattern = terms.length ? literal(terms) : null, seen = new Set();
  let truncated = false;
  outer: for (const doc of docs) {
    if (id !== latest) throw Error('Cancelled');
    const group = editions.get(doc.key)?.id || doc.key;
    if (!pattern && seen.has(group)) continue;
    const hits = pattern ? passages(doc,await documentBody(doc,part),pattern) : [item(doc)];
    for (const hit of hits) {
      // A second edition may include a passage missing from the first.
      if (pattern && seen.has(group) && results.some(r => r.interview_id === group &&
          r.recording_id !== doc.key && r.snippet === hit.snippet)) continue;
      if (results.length >= limit) {truncated=true;break outer;}
      results.push(hit);
      seen.add(group);
    }
  }
  return {ok:true,results,truncated,timing:{total_ms:performance.now()-start,offline:true,revision:current,built:manifest.built}};
}

self.onmessage = async ({data}) => {
  if (data.cancel) {
    if (data.cancel === latest) latest = 0;
    return;
  }
  if (!data.read && new URL(data.url,self.location.href).searchParams.get('action') !== 'channels') latest = data.id;
  try { self.postMessage({id:data.id, payload:await query(data)}); }
  catch (error) { self.postMessage({id:data.id, error:error.message}); }
};
