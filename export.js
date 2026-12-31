// Saves the recap as an MP4 (H.264 video, AAC sound), entirely in the browser.
// exportVideo({ show, sound, onProgress, signal }) returns a Blob.
(() => {
  const RATE = 48000;

  /* ---------- MP4 file ---------- */

  const join = parts => { const out = new Uint8Array(parts.reduce((s, p) => s + p.length, 0)); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out; };
  const u8 = (...v) => Uint8Array.from(v), u16 = (...v) => join(v.map(n => u8(n >> 8 & 255, n & 255)));
  const u32 = (...v) => { const d = new DataView(new ArrayBuffer(v.length * 4)); v.forEach((n, i) => d.setUint32(i * 4, n)); return new Uint8Array(d.buffer); };
  const str = s => Uint8Array.from(s, c => c.charCodeAt(0)), zero = n => new Uint8Array(n);
  const box = (type, ...parts) => { const body = join(parts); return join([u32(body.length + 8), str(type), body]); };
  const full = (type, version, flags, ...parts) => box(type, u32(version << 24 | flags), ...parts);
  const MATRIX = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
  const runs = list => { const out = []; for (const v of list) { const l = out.at(-1); if (l && l[1] === v) l[0]++; else out.push([1, v]); } return out; };

  // track: { type, scale, samples: [{ data, dur, off, key }], entry, width, height, skip }
  function trak(t, id, movie, max) {
    const total = t.samples.reduce((s, x) => s + x.dur, 0), len = Math.min(max, Math.round((total - t.skip) / t.scale * movie)), video = t.type === 'vide';
    const offs = runs(t.samples.map(s => s.off)), chunks = t.chunks;
    return box('trak',
      full('tkhd', 0, 3, u32(0, 0, id, 0, len), zero(8), u16(0, 0, video ? 0 : 0x100, 0), MATRIX, u32(t.width << 16, t.height << 16)),
      box('edts', full('elst', 0, 0, u32(1, len, t.skip, 0x10000))),
      box('mdia',
        full('mdhd', 0, 0, u32(0, 0, t.scale, total), u16(0x55c4, 0)),
        full('hdlr', 0, 0, u32(0), str(t.type), zero(12), str(video ? 'Video\0' : 'Sound\0')),
        box('minf',
          video ? full('vmhd', 0, 1, zero(8)) : full('smhd', 0, 0, zero(4)),
          box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
          box('stbl',
            full('stsd', 0, 0, u32(1), t.entry),
            full('stts', 0, 0, u32(runs(t.samples.map(s => s.dur)).length), ...runs(t.samples.map(s => s.dur)).map(r => u32(...r))),
            offs.length > 1 || offs[0][1] ? full('ctts', 1, 0, u32(offs.length), ...offs.map(r => u32(...r))) : zero(0),
            video ? full('stss', 0, 0, u32(t.samples.filter(s => s.key).length), u32(...t.samples.flatMap((s, i) => s.key ? [i + 1] : []))) : zero(0),
            full('stsc', 0, 0, u32(chunks.length), ...chunks.map((c, i) => u32(i + 1, c.count, 1))),
            full('stsz', 0, 0, u32(0, t.samples.length), u32(...t.samples.map(s => s.data.length))),
            full('stco', 0, 0, u32(chunks.length), u32(...chunks.map(c => c.at))),
            // Tells Apple players that the start delay is already in the edit list, or they skip it twice
            video ? zero(0) : join([full('sgpd', 1, 0, str('roll'), u32(2, 1), u16(0xffff)), full('sbgp', 0, 0, str('roll'), u32(1, t.samples.length, 1))])))));
  }

  function mp4(tracks) {
    // Interleave half a second of each track at a time
    const order = [], pos = tracks.map(() => ({ i: 0, time: 0 }));
    for (const t of tracks) t.chunks = [];
    for (let end = 0.5; pos.some((p, k) => p.i < tracks[k].samples.length); end += 0.5) tracks.forEach((t, k) => {
      const p = pos[k], c = { count: 0, at: 0, size: 0 };
      while (p.i < t.samples.length && p.time / t.scale < end) { const s = t.samples[p.i++]; p.time += s.dur; c.count++; c.size += s.data.length; order.push(s.data); }
      if (c.count) { t.chunks.push(c); (mp4.list ||= []).push(c); }
    });
    const list = mp4.list; mp4.list = null;
    // The picture sets the length: sound is encoded in blocks, so it can run slightly over
    const movie = 1000, len = tracks[0].samples.reduce((s, x) => s + x.dur, 0) / tracks[0].scale * movie;
    const moov = () => box('moov', full('mvhd', 0, 0, u32(0, 0, movie, Math.round(len), 0x10000), u16(0x100, 0), zero(8), MATRIX, zero(24), u32(tracks.length + 1)), ...tracks.map((t, i) => trak(t, i + 1, movie, Math.round(len))));
    const ftyp = box('ftyp', str('isom'), u32(0x200), str('isomiso2avc1mp41'));
    let at = ftyp.length + moov().length + 8; // the index comes first, so the video can start before it has fully loaded
    for (const c of list) { c.at = at; at += c.size; }
    const size = list.reduce((s, c) => s + c.size, 0);
    return new Blob([ftyp, moov(), u32(size + 8), str('mdat'), ...order], { type: 'video/mp4' });
  }

  const bytes = d => ArrayBuffer.isView(d) ? new Uint8Array(d.buffer, d.byteOffset, d.byteLength).slice() : new Uint8Array(d).slice();
  function videoEntry(cfg, w, h) {
    const cs = cfg.colorSpace || {}, n = (map, v) => map[v] || 1;
    return box('avc1', zero(6), u16(1), zero(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), zero(32), u16(0x18, 0xffff), box('avcC', bytes(cfg.description)),
      box('colr', str('nclx'), u16(n({ bt709: 1, bt470bg: 5, smpte170m: 6 }, cs.primaries), n({ bt709: 1, smpte170m: 6, 'iec61966-2-1': 13 }, cs.transfer), n({ bt709: 1, bt470bg: 5, smpte170m: 6 }, cs.matrix)), u8(cs.fullRange ? 128 : 0)));
  }
  function soundEntry(cfg) {
    // The setup bytes for 48 kHz stereo AAC, for browsers that leave them out or wrap them
    let asc = cfg?.description ? bytes(cfg.description) : u8(0x11, 0x90); if (asc[0] === 3 || asc.length > 32) asc = u8(0x11, 0x90);
    const part = (tag, ...p) => { const b = join(p); return join([u8(tag, 0x80, 0x80, 0x80, b.length), b]); };
    return box('mp4a', zero(6), u16(1), zero(8), u16(2, 16), zero(4), u32(RATE * 65536),
      full('esds', 0, 0, part(3, u16(1), u8(0), part(4, u8(0x40, 0x15), zero(3), u32(192000, 192000), part(5, asc)), part(6, u8(2)))));
  }

  /* ---------- Encoding ---------- */

  const stop = signal => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); };
  const queueUnder = (enc, n) => enc.encodeQueueSize < n ? null : new Promise(r => {
    // Not every browser announces a free slot, so look for one as well
    const timer = setInterval(() => { if (enc.state === 'closed' || enc.encodeQueueSize < n) end(); }, 30), end = () => { clearInterval(timer); r(); };
    enc.addEventListener('dequeue', end, { once: true });
  });

  async function encodeSound(buffer, signal) {
    const cfg = { codec: 'mp4a.40.2', sampleRate: RATE, numberOfChannels: 2, bitrate: 192000 };
    if (!window.AudioEncoder || !(await AudioEncoder.isConfigSupported(cfg)).supported) throw new Error('no-aac');
    const samples = []; let meta, fail;
    const enc = new AudioEncoder({ output: (c, m) => { if (m?.decoderConfig) meta = m.decoderConfig; const data = new Uint8Array(c.byteLength); c.copyTo(data); samples.push({ data, dur: 1024, off: 0, key: true }); }, error: e => { fail = e; } });
    enc.configure(cfg);
    const L = buffer.getChannelData(0), R = buffer.getChannelData(1);
    for (let i = 0; i < buffer.length; i += 4800) {
      stop(signal); if (fail) throw fail;
      const n = Math.min(4800, buffer.length - i), data = new Float32Array(n * 2); data.set(L.subarray(i, i + n)); data.set(R.subarray(i, i + n), n);
      const a = new AudioData({ format: 'f32-planar', sampleRate: RATE, numberOfFrames: n, numberOfChannels: 2, timestamp: i / RATE * 1e6, data });
      enc.encode(a); a.close(); await queueUnder(enc, 20);
    }
    await enc.flush(); enc.close(); if (fail) throw fail;
    return { type: 'soun', scale: RATE, samples, entry: soundEntry(meta), width: 0, height: 0, skip: 0 };
  }

  // AAC encoders add a little silence at the start, and how much depends on the computer.
  // Encode a click, see where it comes out, and have players skip that much.
  let delay;
  async function encoderDelay() {
    if (delay !== undefined) return delay;
    const at = 12000, b = new AudioBuffer({ length: 24000, numberOfChannels: 2, sampleRate: RATE });
    for (let c = 0; c < 2; c++) b.getChannelData(c)[at] = 1;
    const sound = await encodeSound(b), file = mp4([sound]), back = await new OfflineAudioContext(2, 1, RATE).decodeAudioData(await file.arrayBuffer());
    const d = back.getChannelData(0); let top = 0, where = at;
    for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > top) { top = Math.abs(d[i]); where = i; }
    // Safari quietly drops the silence when decoding, so count what it dropped as well
    const n = where - at + Math.max(0, sound.samples.length * 1024 - d.length); delay = n > 0 && n < 6000 ? n : 0;
    return delay;
  }

  async function exportVideo({ show, sound, onProgress = () => {}, signal }) {
    const W = Recap.WIDTH, H = Recap.HEIGHT, tracks = [];
    let cfg;
    for (const FPS of [60, 30]) for (const codec of ['avc1.64002a', 'avc1.4d002a', 'avc1.42002a']) {
      if (cfg) break;
      const c = { codec, width: W, height: H, bitrate: 16e6, framerate: FPS, avc: { format: 'avc' } };
      if (window.VideoEncoder && (await VideoEncoder.isConfigSupported(c)).supported) cfg = c;
    }
    if (!cfg) throw new Error('no-h264');
    const FPS = cfg.framerate, frames = Math.round(show.duration * FPS);
    if (sound) { const skip = await encoderDelay(); tracks.push({ ...await encodeSound(sound, signal), skip }); }

    const samples = []; let meta, fail;
    const enc = new VideoEncoder({
      output: (c, m) => {
        if (m?.decoderConfig) meta = m.decoderConfig;
        const data = new Uint8Array(c.byteLength); c.copyTo(data);
        samples.push({ data, dur: 1, off: Math.round(c.timestamp * FPS / 1e6) - samples.length, key: c.type === 'key' });
      }, error: e => { fail = e; },
    });
    enc.configure(cfg);
    const canvas = new OffscreenCanvas(W, H), ctx = canvas.getContext('2d', { alpha: false });
    try {
      for (let i = 0; i < frames; i++) {
        stop(signal); if (fail) throw fail;
        await show.ready?.(i / FPS);
        show.draw(ctx, i / FPS);
        const f = new VideoFrame(canvas, { timestamp: Math.round(i * 1e6 / FPS), duration: Math.round(1e6 / FPS) });
        enc.encode(f, { keyFrame: i % FPS === 0 }); f.close();
        await queueUnder(enc, 8); onProgress((i + 1) / frames);
      }
      await enc.flush(); if (fail) throw fail;
    } finally { if (enc.state !== 'closed') enc.close(); }
    tracks.unshift({ type: 'vide', scale: FPS, samples, entry: videoEntry(meta, W, H), width: W, height: H, skip: 0 });
    return mp4(tracks);
  }

  window.exportVideo = exportVideo;
  window.exportVideo.RATE = RATE;
})();
