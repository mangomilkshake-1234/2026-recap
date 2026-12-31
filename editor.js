// The editor. It only collects settings: renderer.js draws every frame.
(() => {
  const $ = id => document.getElementById(id), ctx = $('view').getContext('2d');
  const MONTHS = 'January February March April May June July August September October November December'.split(' ');
  // Phones have far less memory, so they keep smaller copies and fewer photos
  const phone = matchMedia('(pointer: coarse)').matches && Math.min(screen.width, screen.height) < 600;
  if (phone) Recap.quality = 0.7;
  const MAX = phone ? 30 : 50, CLIPS = phone ? 10 : 50, SPILL = 1.24;
  const PLAY = '<svg width="18" height="20" viewBox="0 0 18 20" fill="currentColor"><path d="M2 1.5v17L17 10z"/></svg>';
  const PAUSE = '<svg width="16" height="18" viewBox="0 0 16 18" fill="currentColor"><rect width="5.5" height="18" rx="1.5"/><rect x="10.5" width="5.5" height="18" rx="1.5"/></svg>';
  const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  let items = [], sample = true, pick = 0, show, t = 0, playing = false, ownBeats = false;
  let theme = 'dark', background, backPick = 0, song = null; // song: { buffer, name, first }

  /* ---------- Timing and drawing ---------- */

  const beat = () => 60 / (clamp(+$('bpm').value, 60, 200) || 120);
  const from = () => song ? +$('from').value : 0;
  // The first beat, counted from where the song starts playing
  const first = () => song ? (((song.first + $('nudge').value / 1000 - from()) % beat()) + beat()) % beat() : 0;
  const startOf = i => first() + items.slice(0, i).reduce((s, it) => s + it.beats, 0) * beat();

  // A clip stays for as many whole beats as fit in its three seconds
  const clipBeats = it => Math.max(1, Math.floor(it.clip.seconds / beat() + 0.05));
  function rebuild() {
    items.forEach(it => { if (it.clip) it.beats = clipBeats(it); });
    show = Recap.create(items, { bpm: 60 / beat(), first: first(), theme, background });
    t = Math.min(t, show.duration);
    save();
    $('length').textContent = `${Math.round(show.duration)} seconds, 1080 × 1920`;
    if (song) {
      const left = song.buffer.duration - from();
      $('songHint').textContent = show.duration > left + 0.3 ? `${song.name}. It repeats to cover the whole video.` : song.name;
    }
  }
  function paint() {
    show.draw(ctx, t); $('time').value = t / show.duration;
    $('clock').textContent = `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
  }
  Clip.changed = () => { if (!playing) show.draw(ctx, t); }; // a paused preview fills in once its frame is open
  function peek(i) { pause(); t = Math.min(startOf(i) + Math.min(0.42, items[i].beats * beat() * 0.42), show.duration); paint(); }

  /* ---------- Playback. With a song, the audio clock drives the picture ---------- */

  let audio, node, base = 0;
  const now = () => song && audio ? audio.currentTime - (audio.outputLatency || 0) : performance.now() / 1000;
  function silence() { if (node) { node.onended = null; node.stop(); node = null; } }
  async function play() {
    if (t >= show.duration - 0.02) t = 0;
    silence(); playing = true; icon();
    if (song) {
      await audio.resume(); if (!playing) return;
      node = source(audio, t); base = audio.currentTime - t;
    } else base = now() - t;
  }
  // Starts the song in an audio context, as it should sound t seconds into the video
  function source(ctx, t) {
    const n = ctx.createBufferSource(); n.buffer = song.buffer; n.connect(ctx.destination);
    let at = from() + t;
    const lead = from() + first(), eight = beat() * 8, whole = Math.floor((song.buffer.duration - lead + 0.02) / eight) * eight;
    if (show.duration > song.buffer.duration - from() + 0.3 && whole > 0) { // repeat whole phrases, so it stays on the beat
      n.loop = true; n.loopStart = lead; n.loopEnd = lead + whole;
      if (at > lead + whole) at = lead + (at - lead) % whole;
    }
    if (at >= song.buffer.duration) return null;
    n.start(0, at); return n;
  }
  function pause() { playing = false; silence(); icon(); }
  function icon() { $('play').innerHTML = playing ? PAUSE : PLAY; $('play').setAttribute('aria-label', playing ? 'Pause' : 'Play'); }
  function tick() {
    if (playing) { t = Math.max(0, now() - base); if (t >= show.duration) { t = 0; play(); } paint(); }
    requestAnimationFrame(tick);
  }

  /* ---------- Photo strip and settings ---------- */

  const press = (box, v) => box.querySelectorAll('button').forEach(b => b.setAttribute('aria-pressed', b.dataset.v === String(v)));

  // Drag with a mouse to reorder. On touch screens a swipe scrolls the strip, so use the Move buttons.
  let drag = null; // { i, x, at }: photo being dragged, where it started, where it would land
  addEventListener('pointermove', e => {
    if (!drag || (drag.at === undefined && Math.abs(e.clientX - drag.x) < 6)) return;
    const box = $('film').getBoundingClientRect(), tiles = [...$('film').children];
    if (e.clientX > box.right - 40) $('film').scrollLeft += 14; else if (e.clientX < box.left + 40) $('film').scrollLeft -= 14;
    drag.at = tiles.slice(0, -1).filter(b => { const q = b.getBoundingClientRect(); return q.left + q.width / 2 < e.clientX; }).length;
    tiles.forEach((b, k) => { b.classList.toggle('drop', k === drag.at); b.classList.toggle('held', k === drag.i); });
  });
  addEventListener('pointerup', () => {
    if (!drag) return;
    const { i, at } = drag;
    if (at === undefined) { drag = null; return; }
    setTimeout(() => { drag = null; }); // the click that follows must not select a photo
    move(i, at > i ? at - 1 : at);
  });
  addEventListener('pointercancel', () => { if (drag) { drag = null; film(); } });
  function film() {
    $('film').replaceChildren(...items.map((it, i) => {
      const b = document.createElement('button'), name = document.createElement('b');
      b.style.width = 34 + it.beats * 38 + 'px'; b.style.backgroundImage = `url(${it.thumb})`;
      b.setAttribute('aria-pressed', i === pick); b.setAttribute('aria-label', `${it.clip ? 'Video' : 'Photo'} ${i + 1}${it.month ? ', ' + it.month : ''}`);
      name.textContent = (it.clip ? '▶\uFE0E ' : '') + (it.month ? it.month.slice(0, 3) : i + 1); b.append(name);
      b.onclick = () => { if (drag) return; select(i); peek(i); };
      b.onpointerdown = e => { if (e.pointerType !== 'touch' && e.button === 0) drag = { i, x: e.clientX }; };
      return b;
    }));
    const add = document.createElement('button'); add.className = 'add'; add.textContent = 'Add photos or videos'; add.onclick = () => $('addFile').click();
    $('film').append(add);
    status(); $('fresh').hidden = sample;
  }
  function status() {
    const left = items.filter(it => it.cut === 'wait' || it.cut === 'work').length;
    $('count').textContent = reading ? reading : left && getting !== null ? `Getting the cutout tool ready: ${getting}%` : left ? `Cutting out people: ${items.length - left} of ${items.length} done` : sample ? 'Sample photos. Add yours to replace them.' : `${items.length} of ${MAX} photos${items.some(it => it.clip) ? ' and videos' : ''}`;
  }

  function select(i) {
    pick = i; const it = items[i];
    $('clipBox').hidden = !it.clip; $('beatsBox').hidden = $('spillBox').hidden = $('cutBox').hidden = !!it.clip; $('remove').textContent = it.clip ? 'Remove video' : 'Remove photo'; document.querySelector('[aria-controls=photo]').textContent = it.clip ? 'This video' : 'This photo';
    highlight(it);
    $('month').value = it.month || ''; $('place').value = it.place || ''; $('spill').value = it.spill;
    $('spillOut').textContent = Math.round(it.spill * 100) + '%'; press($('beats'), it.beats);
    $('spill').disabled = !it.cutout;
    $('cutState').textContent = it.cutout ? 'Done' : { wait: 'Waiting', work: 'Cutting out…', none: 'No person found', fail: 'Didn’t work' }[it.cut] || 'None';
    $('cutBtn').textContent = it.cutout ? 'Remove' : 'Cut out'; $('cutBtn').disabled = !it.cutout && (it.cut === 'wait' || it.cut === 'work');
    $('cutHint').textContent = it.cutout ? '' : 'Your own should be a transparent PNG with the same framing.';
    $('earlier').disabled = i === 0; $('later').disabled = i === items.length - 1; $('remove').disabled = sample;
    [...$('film').children].forEach((b, k) => k < items.length && b.setAttribute('aria-pressed', k === i));
  }
  // The highlight slider, with a small view of the original video to choose from
  let viewed = null;
  function highlight(it) {
    const v = $('clipView'), src = it.clip && it.source;
    if (viewed !== src) {
      if (v.src) { URL.revokeObjectURL(v.src); v.removeAttribute('src'); v.load(); }
      viewed = src; if (src) { v.src = URL.createObjectURL(src); v.load(); }
    }
    if (!it.clip) return;
    const { start, length } = it.clip.info, room = Math.max(0, length - Clip.SECONDS);
    $('clipAt').max = room; $('clipAt').value = start; $('clipOut').textContent = `${start.toFixed(1)} s`;
    $('clipAt').disabled = !src || room < 0.1; v.hidden = !src; if (src) v.currentTime = start;
    $('clipHint').textContent = room < 0.1 ? 'This video is short, so all of it is used.' : src ? 'Three seconds play from here, without the video’s own sound.' : 'To pick another moment, add the video again.';
  }
  let reading = '', picking = null;
  $('clipAt').oninput = e => { $('clipOut').textContent = `${(+e.target.value).toFixed(1)} s`; $('clipView').currentTime = +e.target.value; };
  $('clipAt').onchange = async e => {
    const it = items[pick], at = +e.target.value;
    if (reading && !picking) { highlight(it); return note('Other videos are still being added. Pick the highlight when they’re done.'); }
    picking?.abort(); const mine = picking = new AbortController();
    pause(); reading = 'Reading the highlight…'; status();
    try {
      const clip = await Clip.read(it.source, at, { signal: mine.signal, onProgress: p => { reading = `Reading the highlight: ${Math.floor(p * 100)}%`; status(); } });
      const poster = await clip.poster(); if (mine.signal.aborted) return;
      if (items.includes(it)) { it.clip.rest(); it.clip = clip; it.photo = poster; it.thumb = thumb(poster); it.id = newId(); keepClip(it); }
    } catch (err) { if (err.name === 'AbortError') return; note('Couldn’t read that part of the video. Try another moment.'); }
    picking = null; reading = ''; refresh();
  };

  function refresh() { rebuild(); film(); select(clamp(pick, 0, items.length - 1)); peek(pick); }
  function change(k, v) { items[pick][k] = v; if (k === 'month' && $('auto').checked) byMonth(); refresh(); if (k === 'month') reveal(); }
  function move(a, b) {
    if (b >= 0 && b < items.length && a !== b) {
      items.splice(b, 0, items.splice(a, 1)[0]); pick = b; before = null;
      if ($('auto').checked) { $('auto').checked = false; note('Auto-order is off, so your own order stays.'); }
    }
    refresh();
  }

  // January to December by the month shown, then by the date taken. Without a month, they go last in the order they were in.
  let before = null; // the order to go back to if auto-order is switched off again
  function byMonth() {
    const it = items[pick], month = i => i.month ? MONTHS.indexOf(i.month) : 12;
    const day = i => i.date && +i.date.slice(5, 7) === month(i) + 1 ? i.date : '~'; // a month picked by hand outranks the date
    items = [...items].sort((a, b) => month(a) - month(b) || (day(a) < day(b) ? -1 : day(a) > day(b) ? 1 : 0));
    pick = Math.max(0, items.indexOf(it));
  }
  function reveal() { const b = $('film').children[pick], f = $('film'); f.scrollLeft = b.offsetLeft - f.offsetLeft - (f.clientWidth - b.offsetWidth) / 2; }
  function monthless() {
    const n = $('auto').checked ? items.filter(it => !it.month).length : 0;
    return n ? `${n === 1 ? 'One has' : `${n} have`} no month, so ${n === 1 ? 'it’s' : 'they’re'} at the end. Pick a month to move ${n === 1 ? 'it' : 'them'}.` : '';
  }
  $('auto').onchange = () => {
    if ($('auto').checked) { before = items; byMonth(); if (monthless()) note(monthless()); }
    else if (before && before.length === items.length && before.every(it => items.includes(it))) { const it = items[pick]; items = before; pick = items.indexOf(it); }
    refresh(); reveal();
  };

  // Share the song's beats between the photos: 20 photos over 32 beats gives a mix of 2s and 1s
  function fit() {
    const photos = items.filter(it => !it.clip), taken = items.reduce((s, it) => s + (it.clip ? clipBeats(it) : 0), 0); if (!photos.length) return;
    const long = song.buffer.duration > 60, per = Math.max(1, ((song.buffer.duration - from() - first()) / beat() - taken) / photos.length), up = v => Math.ceil(v - 1e-6);
    const each = Math.round(per * photos.length) / photos.length;
    photos.forEach((it, i) => { it.beats = clamp(up((i + 1) * each) - up(i * each), 1, long ? 2 : 4); });
  }

  /* ---------- Automatic cutouts, one at a time in a worker ---------- */

  let worker, busy = null, toolNote = false, getting = null;
  function next() {
    status();
    if (busy) return;
    const it = items.find(i => i.cut === 'wait');
    if (!it) { if (phone && worker) { worker.terminate(); worker = null; } awake(false); return; } // hand the memory back
    awake(true);
    if (!worker) {
      worker = new Worker('cutout-worker.js', { type: 'module' });
      worker.onmessage = e => done(e.data);
      worker.onerror = () => { worker.terminate(); worker = null; done({ error: 'load' }); };
      if (!toolNote) note(`Getting the cutout tool ready. The first time, it downloads about 35 MB. Your photos stay on this ${phone ? 'phone' : 'computer'}. ${monthless()}`); toolNote = true;
    }
    busy = it; it.cut = 'work'; if (items[pick] === it) select(pick);
    createImageBitmap(it.photo).then(photo => worker.postMessage({ id: 0, photo }, [photo]));
  }
  function done({ started, percent, cutout, error }) {
    if (percent !== undefined) { getting = percent; return status(); }
    if (started) { getting = null; return status(); }
    if (!busy) return;
    const it = busy; busy = null; getting = null;
    if (error) {
      it.cut = 'fail';
      if (!worker || /fetch|network|load/i.test(error)) { items.forEach(i => { if (i.cut === 'wait') i.cut = 'fail'; }); note('The cutout tool couldn’t load. Check your connection, then select a photo and press Cut out.'); }
    } else if (!cutout) it.cut = 'none';
    else {
      const c = document.createElement('canvas'); c.width = cutout.width; c.height = cutout.height; c.getContext('2d').drawImage(cutout, 0, 0); cutout.close();
      if (it.cut === 'work') { it.cutout = c; it.cut = undefined; keepCut(it); } // unless they added their own meanwhile
    }
    if (items.includes(it)) { rebuild(); select(pick); if (!playing) paint(); }
    next();
  }

  let timer;
  function note(msg) { $('note').textContent = msg; $('note').hidden = false; clearTimeout(timer); timer = setTimeout(() => { $('note').hidden = true; }, Math.max(6000, msg.length * 60)); }

  /* ---------- Loading files ---------- */

  // Decode and shrink straight away: 50 full-size photos would not fit in memory
  async function load(file, w = 1070 * Recap.quality, h = 1390 * Recap.quality) {
    const img = await createImageBitmap(file, { imageOrientation: 'from-image' }).catch(async () => { // Safari can open some files only this way
      const i = new Image(), url = URL.createObjectURL(file); i.src = url;
      try { await i.decode(); return await createImageBitmap(i); } finally { URL.revokeObjectURL(url); }
    }), k = Math.min(1, Math.max(w / img.width, h / img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height); img.close();
    return c;
  }
  function thumb(photo) {
    const c = document.createElement('canvas'), k = 260 / photo.width; c.width = 260; c.height = Math.round(photo.height * k);
    c.getContext('2d').drawImage(photo, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.8);
  }

  // The date a JPEG was taken, as "2026:08:14 17:20:05", or null
  async function taken(file) {
    const v = new DataView(await file.slice(0, 262144).arrayBuffer());
    try {
      if (v.getUint16(0) !== 0xffd8) return null;
      for (let p = 2; p < v.byteLength - 10; p += 2 + v.getUint16(p + 2)) {
        if (v.getUint16(p) !== 0xffe1 || v.getUint32(p + 4) !== 0x45786966) continue;
        const o = p + 10, le = v.getUint16(o) === 0x4949, u16 = a => v.getUint16(o + a, le), u32 = a => v.getUint32(o + a, le);
        const find = (dir, tag) => { for (let i = 0, n = u16(dir); i < n; i++) { const e = dir + 2 + i * 12; if (u16(e) === tag) return u32(e + 8); } };
        const main = u32(4), exif = find(main, 0x8769), at = (exif && find(exif, 0x9003)) || find(main, 0x0132);
        if (!at) return null;
        let s = ''; for (let i = 0; i < 19; i++) s += String.fromCharCode(v.getUint8(o + at + i));
        return /^\d{4}:(0[1-9]|1[0-2]):/.test(s) ? s : null;
      }
    } catch { /* damaged or unusual file: no date */ }
    return null;
  }

  const many = n => n === 1 ? '1 photo' : `${n} photos`;
  const same = (a, b) => Math.abs(a.width / a.height - b.width / b.height) < 0.01;
  async function addPhotos(files) {
    files = [...files].filter(f => /^(image|video)\//.test(f.type) || /\.(hei[cf]|jpe?g|png|webp|mov|mp4|m4v|webm)$/i.test(f.name)).sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (!files.length) return;
    if (reading) return note('A video is still being read. Add more when it’s done.');
    const key = f => f.name.replace(/[-_ ]?(photo|cutout)?\.\w+$/i, '').toLowerCase(), isCut = f => /cutout\.(png|webp)$/i.test(f.name);
    const cuts = new Map(files.filter(isCut).map(f => [key(f), f])), photos = files.filter(f => !isCut(f));
    const room = MAX - (sample ? 0 : items.length), added = [], failed = [];
    const isVideo = f => f.type.startsWith('video/') || /\.(mov|mp4|m4v|webm)$/i.test(f.name), videos = photos.slice(0, room).filter(isVideo);
    let clips = sample ? 0 : items.filter(it => it.clip).length, nth = 0, extra = 0;
    note(videos.length ? 'Adding your files. Videos take a few seconds each.' : `Adding ${many(Math.min(photos.length, room))}…`);
    for (const f of photos.slice(0, room)) {
      try {
        if (isVideo(f)) {
          if (clips >= CLIPS) { extra++; continue; }
          nth++; awake(true); pause(); reading = `Reading video ${nth} of ${videos.length}…`; status();
          const clip = await Clip.read(f, undefined, { onProgress: p => { reading = `Reading video ${nth} of ${videos.length}: ${Math.floor(p * 100)}%`; status(); } });
          const [photo, date] = [await clip.poster(), await Clip.taken(f)];
          const it = { id: newId(), photo, clip, source: f, date, thumb: thumb(photo), month: date ? MONTHS[date.slice(5, 7) - 1] : '', place: '', beats: 6, spill: SPILL };
          clips++; added.push(it); keepClip(it); continue;
        }
        const [photo, date] = [await load(f), await taken(f)], it = { id: newId(), photo, date, thumb: thumb(photo), month: date ? MONTHS[date.slice(5, 7) - 1] : '', place: '', beats: 2, spill: SPILL };
        it.cut = 'wait';
        if (cuts.has(key(f))) { const cutout = await load(cuts.get(key(f))); if (same(cutout, photo)) { it.cutout = cutout; it.cut = undefined; } else failed.push(cuts.get(key(f)).name); }
        added.push(it); keep(it.id, photo, 'image/jpeg'); if (it.cutout) keepCut(it);
      } catch { failed.push(f.name); }
    }
    reading = ''; status();
    if (added.length) {
      if (added.every(it => it.date)) added.sort((a, b) => a.date.localeCompare(b.date));
      const fresh = sample; pick = fresh ? 0 : items.length; items = fresh ? added : [...items, ...added]; sample = false; before = null;
      if ($('auto').checked) { byMonth(); if (fresh) pick = 0; }
      if (song && !ownBeats) fit();
      refresh(); reveal();
    }
    const heic = failed.some(n => /\.hei[cf]$/i.test(n));
    if (failed.length) note(`Couldn't use ${failed.slice(0, 3).join(', ')}${failed.length > 3 ? ` and ${failed.length - 3} more` : ''}. ${heic ? 'Chrome can’t open HEIC photos. Export them as JPEG first.' : failed.some(n => /\.(mov|mp4|m4v|webm)$/i.test(n)) ? 'This browser can’t open that video. Try saving it as an MP4.' : 'Use JPG or PNG, and give cutouts the same framing as their photo.'}`);
    else if (extra) note(`A recap holds up to ${CLIPS} videos on a phone, so ${extra} didn’t fit.`);
    else if (photos.length > room) note(`${added.length ? `Added ${many(added.length)}. ` : ''}A recap holds up to ${MAX} photos and videos.`);
    else note(`${videos.length ? 'Added. Click a video to pick its three-second highlight.' : `Added ${many(added.length)}.`} ${monthless()}`);
    next();
  }

  async function setSong(file, kept) {
    pause(); $('songHint').textContent = 'Finding the beat…';
    try {
      audio ||= new AudioContext();
      if (navigator.audioSession) navigator.audioSession.type = 'playback'; // plays even when an iPhone is on silent
      const buffer = await audio.decodeAudioData(await file.arrayBuffer()), found = kept || await findBeat(buffer);
      if (!kept) await store.put('song', file).catch(unsaved);
      song = { buffer, name: file.name, first: found ? found.first : 0 };
      if (found) $('bpm').value = +found.bpm.toFixed(1);
      $('from').max = Math.max(0, Math.floor(buffer.duration - 5)); $('from').value = kept ? kept.from : 0; $('nudge').value = kept ? kept.nudge : 0; $('songOnly').hidden = false; $('songBtn').textContent = 'Change song';
      labels(); if (!ownBeats && !kept) fit(); t = 0; rebuild(); film(); select(pick); paint();
      if (!found) note("Couldn't find a steady beat. Type the beats per minute yourself.");
    } catch { $('songHint').textContent = song ? song.name : 'Choose an MP3, M4A or WAV file.'; note(`Couldn't open ${file.name}.`); }
  }
  function labels() { $('fromOut').textContent = `${(+$('from').value).toFixed(1)} s`; $('nudgeOut').textContent = `${$('nudge').value} ms`; }
  function retime() { labels(); const on = playing; pause(); rebuild(); paint(); if (on) play(); }

  /* ---------- Controls ---------- */

  $('month').innerHTML = '<option value="">No month</option>' + MONTHS.map(m => `<option>${m}</option>`).join('');
  $('month').onchange = e => change('month', e.target.value);
  $('place').onchange = e => change('place', e.target.value.trim());
  $('spill').oninput = e => { $('spillOut').textContent = Math.round(e.target.value * 100) + '%'; };
  $('spill').onchange = e => change('spill', +e.target.value);
  $('beats').onclick = e => { if (e.target.dataset.v) { ownBeats = true; change('beats', +e.target.dataset.v); } };
  $('earlier').onclick = () => move(pick, pick - 1);
  $('later').onclick = () => move(pick, pick + 1);
  $('remove').onclick = () => {
    items.splice(pick, 1);
    if (!items.length) samples(); else { if (song && !ownBeats) fit(); pick = Math.min(pick, items.length - 1); refresh(); }
  };
  $('cutBtn').onclick = () => { const it = items[pick]; if (it.cutout) change('cutout', undefined); else { it.cut = 'wait'; select(pick); next(); } };
  $('cutOwn').onclick = () => $('cutFile').click();

  const picker = (id, fn) => { $(id).onchange = async e => { const files = [...e.target.files]; e.target.value = ''; if (files.length) await fn(files); }; };
  picker('addFile', addPhotos);
  picker('songFile', files => setSong(files[0]));
  picker('cutFile', async ([f]) => {
    try { const cutout = await load(f); if (same(cutout, items[pick].photo)) { items[pick].cut = undefined; items[pick].cutout = cutout; keepCut(items[pick]); refresh(); } else note('That cutout has a different shape from the photo, so it won’t line up.'); }
    catch { note(`Couldn't open ${f.name}. Use a transparent PNG.`); }
  });
  picker('backFile', async ([f]) => {
    try { background = await load(f, 1080, 1920); backPick = 'photo'; keep('back', background, 'image/jpeg'); press($('backs'), 'photo'); rebuild(); paint(); } catch { note(`Couldn't open ${f.name}. Use JPG or PNG.`); }
  });
  $('songBtn').onclick = () => $('songFile').click();
  $('backBtn').onclick = () => $('backFile').click();

  $('theme').onclick = e => { if (!e.target.dataset.v) return; theme = e.target.dataset.v; press($('theme'), theme); rebuild(); paint(); };
  function sunset() {
    const c = document.createElement('canvas'); c.width = 1080; c.height = 1920; const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 1920);
    [[0, '#ea906c'], [0.16, '#f0b991'], [0.29, '#f3cea7'], [0.41, '#f6ddb7'], [0.51, '#f4e5bc'], [0.66, '#e8e1c4'], [0.82, '#cfd8c9'], [1, '#a5cccf']].forEach(s => g.addColorStop(...s));
    x.fillStyle = g; x.fillRect(0, 0, 1080, 1920); return c;
  }
  const BACKS = [['Sunset', background = sunset(), 'var(--sunset)'], ['Match the sheet', undefined, '#14171f'], ['Coral', '#ea906c'], ['Sky', '#a5cccf']];
  BACKS.forEach(([name, value, css], i) => {
    const b = document.createElement('button'); b.style.background = css || value; b.dataset.v = i; b.title = name; b.setAttribute('aria-label', name);
    b.onclick = () => { background = value; backPick = i; press($('backs'), i); rebuild(); paint(); }; $('backs').append(b);
  });
  const own = Object.assign(document.createElement('input'), { type: 'color', value: '#f4e5bc', title: 'Any colour' }); own.setAttribute('aria-label', 'Any colour');
  own.oninput = () => { background = backPick = own.value; press($('backs'), ''); rebuild(); paint(); }; $('backs').append(own);

  $('bpm').onchange = () => { $('bpm').value = clamp(+$('bpm').value || 120, 60, 200); retime(); };
  $('from').oninput = $('nudge').oninput = labels;
  $('from').onchange = () => { if (!ownBeats) { fit(); film(); select(pick); } retime(); };
  $('nudge').onchange = retime;
  $('fit').onclick = () => { ownBeats = false; fit(); rebuild(); film(); select(pick); paint(); };

  /* ---------- Export ---------- */

  let job = null, lock = null;
  // Keeps the screen on during long jobs: phones stop the page when it goes dark
  async function awake(on) {
    try { if (on && !lock) lock = await navigator.wakeLock.request('screen'); else if (!on && !job && lock) { lock.release(); lock = null; } } catch { /* not supported */ }
  }
  let file = null;
  $('share').onclick = async () => {
    try { await navigator.share({ files: [file] }); } catch (e) { if (e.name !== 'AbortError') download(); }
  };
  function download() {
    const a = document.createElement('a'), url = URL.createObjectURL(file); a.href = url; a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
  }
  $('close').onclick = () => $('ready').close();
  $('ready').onclose = () => { URL.revokeObjectURL($('result').src); $('result').removeAttribute('src'); $('result').load(); };
  $('export').onclick = async () => {
    if (job) return job.abort();
    if (reading) return note('A video is still being read. Try again in a moment.');
    if (items.some(i => i.cut === 'wait' || i.cut === 'work')) return note('Some photos are still being cut out. Try again when they’re done.');
    pause(); job = new AbortController(); awake(true); if (phone) $('length').textContent = 'Keep this page open until it’s done.'; const label = p => { $('export').textContent = `Cancel, ${Math.floor(p * 100)}% done`; }; label(0);
    try {
      // Its own copy, so edits made while it saves don't change the video
      const copy = Recap.create(items.map(it => it.clip ? { ...it, clip: it.clip.copy() } : it), { ...show.options }); let sound = null;
      if (song) {
        const rate = exportVideo.RATE, off = new OfflineAudioContext(2, Math.ceil(copy.duration * rate), rate), out = off.createGain();
        out.gain.setValueAtTime(1, Math.max(0, copy.duration - 0.4)); out.gain.linearRampToValueAtTime(0, copy.duration); out.connect(off.destination);
        const n = source(off, 0); if (n) { n.disconnect(); n.connect(out); } sound = await off.startRendering();
      }
      file = new File([await exportVideo({ show: copy, sound, onProgress: label, signal: job.signal })], '2026-recap.mp4', { type: 'video/mp4' });
      // Phones open their share sheet, which can save to Photos. That needs a fresh tap, so ask for one.
      if (phone && navigator.canShare?.({ files: [file] })) { $('result').src = URL.createObjectURL(file); $('ready').showModal(); }
      else { download(); note('Saved as 2026-recap.mp4 in your downloads.'); }
    } catch (e) {
      if (e.name === 'AbortError') note('Export cancelled.');
      else if (e.message === 'no-h264') note('This browser can’t save MP4 video. Update it, or try Chrome on a computer.');
      else if (e.message === 'no-aac') note('This browser can’t save the song. Update your phone or browser, or try Chrome on a Mac or Windows computer.');
      else note(`The export stopped: ${e.message}`);
    }
    job = null; awake(false); rebuild(); $('export').textContent = 'Export video';
  };

  $('play').onclick = () => playing ? pause() : play();
  $('time').oninput = e => { pause(); t = e.target.value * show.duration; paint(); };
  document.querySelectorAll('[role=tab]').forEach(tab => { tab.onclick = () => document.querySelectorAll('[role=tab]').forEach(o => { const on = o === tab; o.setAttribute('aria-selected', on); $(o.getAttribute('aria-controls')).hidden = !on; }); });

  // Photos can also be dropped anywhere on the page
  const hasFiles = e => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  addEventListener('dragover', e => { if (hasFiles(e)) { e.preventDefault(); document.body.classList.add('over'); } });
  addEventListener('dragleave', e => { if (!e.relatedTarget) document.body.classList.remove('over'); });
  addEventListener('drop', e => { if (hasFiles(e)) { e.preventDefault(); document.body.classList.remove('over'); addPhotos(e.dataTransfer.files); } });
  addEventListener('beforeunload', e => { if (!sample && (reading || lost || saving || job)) e.preventDefault(); });

  $('about').onclick = () => $('hello').showModal();
  $('start').onclick = () => $('hello').close();
  $('hello').onclose = () => { try { localStorage.setItem('recap-hello', '1'); } catch { /* private window */ } };

  /* ---------- Saving as you go ---------- */

  let saving = 0, lost = false, soon, loaded = false, count = 0;
  const newId = () => `p${Date.now()}-${count++}`;
  function unsaved() { if (!lost) note('This browser can’t save your work, so export before you close the page.'); lost = true; }
  async function keep(key, canvas, type) {
    saving++;
    try { const blob = await new Promise(r => canvas.toBlob(r, type, 0.93)); if (!blob) throw 0; await store.put(key, blob); } catch { unsaved(); }
    saving--;
  }
  async function keepClip(it) {
    saving++; const { blob, ...pack } = it.clip.pack(); it.pack = pack;
    try { await store.put(it.id, blob); } catch { unsaved(); }
    saving--;
  }
  const keepCut = it => { it.cutId = newId(); keep(it.cutId, it.cutout, 'image/png'); };
  function save() {
    if (!loaded || sample) return;
    clearTimeout(soon); soon = setTimeout(async () => {
      const list = items.map(({ id, cutId, cutout, cut, month, place, beats, spill, date, pack }) => ({ id, cutId: cutout && cutId, cut, month, place, beats, spill, date, pack }));
      try {
        await store.put('recap', { list, auto: $('auto').checked, theme, backPick, ownBeats, bpm: +$('bpm').value, song: song && { name: song.name, first: song.first, from: from(), nudge: +$('nudge').value } });
        // Forget pictures that are no longer used, but only once nothing new is on its way in
        if (saving) return;
        const used = new Set(['recap', 'song', 'back', ...list.flatMap(i => [i.id, i.cutId])]);
        for (const k of await store.keys()) if (!used.has(k)) await store.drop(k);
      } catch { unsaved(); }
    }, 400);
  }
  async function restore() {
    const was = await store.get('recap'); if (!was?.list?.length) return false;
    const found = [];
    for (const { cutId, ...it } of was.list) {
      const blob = await store.get(it.id); if (!blob) continue;
      if (it.pack) { it.clip = Clip.unpack(blob, it.pack); it.photo = await it.clip.poster(); } else it.photo = await load(blob);
      it.thumb = thumb(it.photo); if (it.cut === 'work') it.cut = 'wait';
      const cut = cutId && await store.get(cutId); if (cut) { it.cutout = await load(cut); it.cutId = cutId; }
      found.push(it);
    }
    if (!found.length) return false;
    items = found; sample = false; pick = 0; $('auto').checked = !!was.auto; theme = was.theme; ownBeats = was.ownBeats; $('bpm').value = was.bpm;
    const back = was.backPick === 'photo' && await store.get('back');
    if (back) { background = await load(back, 1080, 1920); backPick = 'photo'; }
    else if (typeof was.backPick === 'number') { backPick = was.backPick; background = BACKS[backPick][1]; }
    else if (was.backPick !== 'photo') background = backPick = own.value = was.backPick;
    refresh();
    const tune = was.song && await store.get('song');
    if (tune) await setSong(new File([tune], was.song.name), { ...was.song, bpm: was.bpm });
    return true;
  }
  $('fresh').onclick = async () => {
    if (!confirm('Start over? This removes your photos, videos, song and settings from this page. Your original files aren’t touched.')) return;
    pause(); clearTimeout(soon); sample = true;
    try { for (const k of await store.keys()) await store.drop(k); } catch { /* nothing was saved */ }
    location.reload();
  };

  function samples() {
    sample = true; pick = 0; ownBeats = false; $('auto').checked = true; before = null;
    items = PLACEHOLDERS.map(p => ({ ...p, thumb: thumb(p.photo), beats: 3, spill: p.spill || SPILL }));
    refresh();
  }

  (async () => {
    await Recap.ready;
    samples(); t = 0;
    try { await restore(); } catch { unsaved(); }
    loaded = true; press($('theme'), theme); press($('backs'), backPick); requestAnimationFrame(tick);
    let seen = false; try { seen = localStorage.getItem('recap-hello'); } catch { /* private window */ }
    if (!seen) $('hello').showModal();
    if (sample) play(); else { save(); next(); }
  })();
})();
