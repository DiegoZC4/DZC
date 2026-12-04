(() => {
  'use strict';
  const $ = id => document.getElementById(id);
  const audio = $('setAudio'), list = $('setList'), repeat = $('setRepeat');
  const media = navigator.mediaSession, base = document.body.dataset.practice;
  const params = new URL(location.href).searchParams, mode = params.get('play');
  const aliases = {'the-circle':'circle','old-devil-time':'devil','hymn-to-breaking-strain':'strain',
    'losing-it':'losing','bold-orion':'orion','who-by-fire':'fire','no-one-survives':'survives',
    'auld-lang-syne':'auld','songs-stay-sung':'stay','ballad-of-smallpox-gone':'smallpox',
    'here-comes-the-sun':'sun','a-toast-for-unknown-heroes':'heroes','brighter-than-today':'brighter'};
  const excluded = new Set();
  let songs = [], selected = -1, generation = 0;
  const clock = seconds => {
    const s = Math.floor(seconds);
    return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
  };
  const credit = song => [song.label, song.tempo !== 1 ? Math.round(song.tempo * 100) + '% tempo' : ''].filter(Boolean).join(' · ');
  const enabled = () => songs.map((_,i) => i).filter(i => !excluded.has(songs[i].id));
  const repeating = () => repeat.getAttribute('aria-pressed') === 'true';
  function shareUrl() {
    const url = new URL(location.href);
    url.searchParams.set('play', repeating() ? 'loop' : 'once');
    const skipped = songs.filter(s => excluded.has(s.id)).map(s => aliases[s.id] || s.id);
    if (skipped.length) url.searchParams.set('exclude', skipped.join(','));
    else url.searchParams.delete('exclude');
    return url;
  }
  function syncUrl() {
    history.replaceState(history.state, '', shareUrl());
    $('setShareUrl').hidden = true; $('setCopied').textContent = '';
  }
  function updateCounts() {
    const on = enabled();
    $('setLength').textContent = (on.length === songs.length ? songs.length : on.length + ' of ' + songs.length) +
      ' songs · ' + clock(on.reduce((n,i) => n + songs[i].frames / songs[i].rate, 0));
    $('setPrev').disabled = $('setNext').disabled = !on.length;
  }
  function start() {
    const token = generation;
    $('setError').textContent = '';
    audio.play().catch(err => {
      if (generation === token && err.name !== 'AbortError')
        $('setError').textContent = err.name === 'NotAllowedError' ? 'Tap play to start the set.' : 'Could not play this track. Try again or select another song.';
    });
  }
  function choose(index, play) {
    if (!songs[index] || excluded.has(songs[index].id)) return;
    const song = songs[index];
    if (index !== selected) {
      generation++;
      if (selected >= 0) list.children[selected].firstChild.removeAttribute('aria-current');
      selected = index;
      list.children[index].firstChild.setAttribute('aria-current', 'true');
      $('setTitle').textContent = song.title;
      $('setArtist').textContent = credit(song);
      const href = new URL(base, location.href);
      href.search = new URLSearchParams({reader:'1', view:'lead', ref:song.ref, edit:'1'}).toString();
      href.hash = song.id; $('setChart').href = href; $('setChart').hidden = false;
      if (media && window.MediaMetadata)
        media.metadata = new MediaMetadata({title:song.title, artist:credit(song), album:'2026 Solstice Band'});
      $('setError').textContent = '';
      audio.src = 'band-set/' + song.file;
      audio.load();
    }
    if (play) { if (audio.ended) audio.currentTime = 0; start(); }
  }
  function skip(delta, play = !audio.paused) {
    const on = enabled();
    if (on.length) choose(delta > 0 ? (on.find(i => i > selected) ?? on[0]) :
      (on.filter(i => i < selected).at(-1) ?? on.at(-1)), play);
  }
  function togglePlay() {
    if (selected < 0) return;
    if (audio.paused) start(); else audio.pause();
  }
  function playbackState(state){
    if(!media)return;
    try{
      media.playbackState=state;
      if(Number.isFinite(audio.duration)&&audio.duration>0)
        media.setPositionState?.({duration:audio.duration,playbackRate:audio.playbackRate,position:Math.min(audio.duration,audio.currentTime)});
    }catch{}
  }
  audio.addEventListener('playing',()=>{
    try{if(navigator.audioSession)navigator.audioSession.type='playback';}catch{}
    playbackState('playing');
  });
  audio.addEventListener('pause',()=>playbackState('paused'));
  audio.addEventListener('seeked',()=>playbackState(audio.paused?'paused':'playing'));
  audio.addEventListener('ended', () => {
    if (enabled().some(i => i > selected) || repeating()) skip(1, true);
  });
  audio.addEventListener('error', () => { $('setError').textContent = 'This track could not load. Check the connection or select another song.'; });
  $('setPrev').onclick = () => skip(-1);
  $('setNext').onclick = () => skip(1);
  repeat.onclick = () => { repeat.setAttribute('aria-pressed', String(!repeating())); syncUrl(); };
  $('setShare').onclick = async () => {
    const url = shareUrl().href;
    try {
      await navigator.clipboard.writeText(url);
      $('setCopied').textContent = 'Playlist link copied.';
    } catch {
      const field = $('setShareUrl'); field.value = url; field.hidden = false; field.focus(); field.select();
    }
  };
  function setIncluded(i, include) {
    const id = songs[i].id, row = list.children[i], playing = !audio.paused;
    if (include) excluded.delete(id); else excluded.add(id);
    row.firstChild.disabled = !include;
    row.lastChild.setAttribute('aria-pressed', String(include));
    updateCounts(); syncUrl();
    if (include && selected < 0) choose(i, false);
    if (!include && i === selected) {
      if (enabled().length) skip(1, playing);
      else {
        generation++; selected = -1; row.firstChild.removeAttribute('aria-current');
        audio.pause(); audio.removeAttribute('src'); audio.load();
        if (media) media.metadata = null;
        $('setChart').hidden = true; $('setError').textContent = '';
        $('setTitle').textContent = 'No songs selected'; $('setArtist').textContent = '';
      }
    }
  }
  list.onclick = event => {
    const button = event.target.closest('button[data-index]');
    if (!button) return;
    const i = Number(button.dataset.index);
    if (button.classList.contains('set-include')) { setIncluded(i, excluded.has(songs[i].id)); return; }
    if (i === selected) togglePlay(); else choose(i, true);
  };
  document.addEventListener('keydown', e => {
    if (selected < 0 || e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.isComposing || e.target.closest('input')) return;
    const key = e.key.toLowerCase();
    if (e.shiftKey && (key === 'n' || key === 'p')) skip(key === 'n' ? 1 : -1);
    else if (key === 'k' || (key === ' ' && !e.target.closest('audio,button,a'))) togglePlay();
    else if (key === 'm') audio.muted = !audio.muted;
    else if ((key === 'j' || key === 'l') && Number.isFinite(audio.duration))
      audio.currentTime = Math.max(0, Math.min(audio.duration, audio.currentTime + (key === 'l' ? 10 : -10)));
    else return;
    e.preventDefault();
  });
  if (media) for (const [action, handler] of Object.entries({
    previoustrack:() => skip(-1), nexttrack:() => skip(1), play:start, pause:() => audio.pause(),
    stop:()=>audio.pause(),seekto:e=>{if(Number.isFinite(e.seekTime)&&Number.isFinite(audio.duration))audio.currentTime=Math.min(audio.duration,Math.max(0,e.seekTime));}
  })) {
    try { media.setActionHandler(action, handler); } catch { /* Unsupported system transport action. */ }
  }
  const span = (cls, value) => {
    const node = document.createElement('span');
    node.className = cls; node.textContent = value; return node;
  };
  async function init() {
    const res = await fetch('band-set/index.json');
    if (!res.ok) throw new Error('playlist');
    const book = await res.json();
    if (book.version !== 1 || !book.songs?.length) throw new Error('playlist');
    songs = book.songs;
    const skipIds = new Set(params.getAll('exclude').flatMap(x => x.toLowerCase().split(',').map(s => s.trim())));
    repeat.setAttribute('aria-pressed', String(mode !== 'once'));
    songs.forEach((song, i) => {
      const li = document.createElement('li'), button = document.createElement('button'), details = document.createElement('span');
      if (skipIds.has(song.id) || skipIds.has(aliases[song.id])) excluded.add(song.id);
      const included = !excluded.has(song.id);
      button.type = 'button'; button.dataset.index = String(i); button.className = 'set-track'; button.disabled = !included;
      details.append(span('set-name', song.title), span('set-source', credit(song)));
      button.append(span('set-number', String(i + 1)), details, span('set-duration', clock(song.frames / song.rate)));
      const toggle = document.createElement('button');
      toggle.type = 'button'; toggle.className = 'set-include'; toggle.dataset.index = String(i);
      toggle.title = 'Include ' + song.title + ' in rotation'; toggle.setAttribute('aria-label', toggle.title);
      toggle.setAttribute('aria-pressed', String(included));
      toggle.innerHTML = '<i class="when-on" data-lucide="circle-check"></i><i class="when-off" data-lucide="circle"></i>';
      li.append(button,toggle); list.append(li);
    });
    window.lucide?.createIcons(); updateCounts(); $('setShare').disabled = false;
    if (enabled().length) choose(enabled()[0], ['loop','once','1'].includes(mode));
    else $('setTitle').textContent = 'No songs selected';
  }
  window.lucide?.createIcons();
  init().catch(() => { $('setTitle').textContent = 'Band playlist unavailable'; $('setError').textContent = 'Reload to try again.'; });
})();
