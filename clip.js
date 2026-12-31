// Three-second clips from videos. The clip is kept as small pictures, so the preview and the
// export show exactly the same frames and the clip can be saved with the rest of the recap.
//   Clip.read(file, start, { onProgress, signal }) picks a moment; leave start out for the middle.
(() => {
  const SECONDS = 3, FPS = 30, W = 484, H = 630; // the size of the centre card
  const wait = (el, event, ms) => new Promise((ok, no) => {
    const end = fn => () => { clearTimeout(timer); el.removeEventListener(event, good); el.removeEventListener('error', bad); fn(); };
    const good = end(ok), bad = end(() => no(new Error('unreadable'))), timer = setTimeout(bad, ms);
    el.addEventListener(event, good); el.addEventListener('error', bad);
  });

  class Clip {
    // frames: JPEG blobs. info: { start, length, name }, where length is the whole video in seconds
    constructor(frames, info) { this.frames = frames; this.info = info; this.near = new Map(); this.loading = new Map(); this.at = 0; }
    get seconds() { return this.frames.length / FPS; }
    copy() { return new Clip(this.frames, this.info); }
    index(time) { return Math.min(this.frames.length - 1, Math.max(0, Math.floor(time * FPS + 1e-6))); }

    load(i) {
      if (this.near.has(i)) return Promise.resolve();
      if (!this.loading.has(i)) this.loading.set(i, createImageBitmap(this.frames[i]).then(b => {
        this.loading.delete(i);
        if (this.resting || i < this.at - 2 || i > this.at + 10) return b.close(); // no longer needed
        this.near.set(i, b); if (i === this.at) Clip.changed?.();
      }, () => { this.loading.delete(i); }));
      return this.loading.get(i);
    }
    // The picture for this moment, or the closest earlier one while it is still being opened
    frame(time) {
      this.at = this.index(time); this.resting = false;
      for (const [k, b] of this.near) if (k < this.at - 2 || k > this.at + 10) { b.close(); this.near.delete(k); }
      for (let k = this.at; k <= Math.min(this.at + 6, this.frames.length - 1); k++) this.load(k);
      for (let k = this.at; k >= this.at - 2; k--) if (this.near.has(k)) return this.near.get(k);
      return null;
    }
    async ready(time) { this.at = this.index(time); this.resting = false; await this.load(this.at); }
    rest() { this.resting = true; for (const b of this.near.values()) b.close(); this.near.clear(); }

    async poster() {
      const b = await createImageBitmap(this.frames[0]), c = document.createElement('canvas'); c.width = b.width; c.height = b.height;
      c.getContext('2d').drawImage(b, 0, 0); b.close(); return c;
    }
    // For saving: one file with every frame, and the sizes needed to take it apart again
    pack() { return { blob: new Blob(this.frames), sizes: this.frames.map(f => f.size), ...this.info }; }
    static unpack(blob, { sizes, ...info }) { let p = 0; return new Clip(sizes.map(s => blob.slice(p, p += s, 'image/jpeg')), info); }
  }

  Clip.SECONDS = SECONDS;
  Clip.read = async (file, start, { onProgress = () => {}, signal } = {}) => {
    const v = document.createElement('video'), url = URL.createObjectURL(file);
    v.muted = true; v.playsInline = true; v.preload = 'auto'; v.src = url;
    try {
      if (v.readyState < 2) { v.load(); await wait(v, 'loadeddata', 20000); }
      const length = v.duration;
      if (!v.videoWidth || !isFinite(length) || length <= 0) throw new Error('unreadable');
      const span = Math.min(SECONDS, length), count = Math.max(1, Math.floor(span * FPS + 1e-3));
      start = Math.min(Math.max(0, start ?? (length - span) / 2), length - span);
      const k = Math.max(W / v.videoWidth, H / v.videoHeight), w = v.videoWidth * k, h = v.videoHeight * k, frames = new Array(count);
      const stop = () => { if (signal?.aborted) throw new DOMException('Cancelled', 'AbortError'); };
      let told = performance.now();
      const grab = async i => {
        const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = W; c.height = H; x.imageSmoothingQuality = 'high';
        x.drawImage(v, (W - w) / 2, (H - h) / 2, w, h);
        const f = await new Promise(r => c.toBlob(r, 'image/jpeg', 0.88)); if (!f) throw new Error('unreadable');
        frames[i] = f;
        // Changing the page for every frame can stall the video, so report twice a second
        if (performance.now() - told > 500) { told = performance.now(); onProgress(frames.filter(Boolean).length / count); }
      };
      const seek = async to => {
        to = Math.min(to, length - 0.001); if (Math.abs(v.currentTime - to) < 1e-4) return;
        const there = wait(v, 'seeked', 10000); v.currentTime = to; await there;
      };
      // Jumping to each frame is exact, but slow for some videos. If so, play the rest through once
      // and jump only to the frames that playing missed.
      let passes = 0, jumps = 0, began = performance.now();
      for (let i = 0; i < count; i++) {
        if (frames[i]) continue;
        stop(); await seek(start + (i + 0.5) / FPS); await grab(i);
        if (++jumps % 6) continue;
        const left = count - frames.filter(Boolean).length, each = (performance.now() - began) / 6;
        if (left > 10 && left * each > 4000 && passes < 3 && v.requestVideoFrameCallback) { passes++; await through(i + 1); }
        began = performance.now();
      }
      async function through(from) {
        const jobs = []; let over = false, last = from - 1, lastTime = start + last / FPS;
        await seek(start + from / FPS);
        await new Promise(end => {
          let idle = setTimeout(end, 2500);
          const see = (_, { mediaTime }) => {
            if (over) return; // jumping to a frame later also counts as showing one
            clearTimeout(idle); idle = setTimeout(end, 2500);
            const i = Math.floor((mediaTime - start) * FPS + 0.01);
            if (i > last && i < count && !frames[i]) {
              const job = grab(i).then(() => { for (let k = i - 1; k > before && steady; k--) frames[k] ||= frames[before]; }), before = last, steady = mediaTime - lastTime < 0.07;
              jobs.push(job); last = i; lastTime = mediaTime;
            }
            if (i >= count - 1 || v.ended || signal?.aborted) { clearTimeout(idle); end(); } else v.requestVideoFrameCallback(see);
          };
          v.requestVideoFrameCallback(see); v.onended = end; v.play().catch(end);
        });
        over = true; v.onended = null; v.pause(); await Promise.all(jobs); stop();
      }
      return new Clip(frames, { start, length, name: file.name });
    } finally { v.removeAttribute('src'); v.load(); URL.revokeObjectURL(url); }
  };

  // When an MP4 or MOV was filmed, as "2026:08:14 17:20:05", or null
  Clip.taken = async file => {
    try {
      for (let p = 0; p < file.size - 8;) {
        const v = new DataView(await file.slice(p, p + 16).arrayBuffer());
        let size = v.getUint32(0); const type = v.getUint32(4);
        if (size === 1) size = Number(v.getBigUint64(8)); else if (size === 0) size = file.size - p;
        if (size < 8) return null;
        if (type !== 0x6d6f6f76) { p += size; continue; } // looking for "moov"
        if (size > 5e7) return null;
        const d = new DataView(await file.slice(p, p + size).arrayBuffer()), s = new TextDecoder('latin1').decode(d);
        const own = s.match(/(20\d\d)-(\d\d)-(\d\d)T(\d\d:\d\d:\d\d)/); // iPhones write the local time here
        if (own) return `${own[1]}:${own[2]}:${own[3]} ${own[4]}`;
        const m = s.indexOf('mvhd'); if (m < 0) return null;
        const secs = d.getUint8(m + 4) ? Number(d.getBigUint64(m + 8)) : d.getUint32(m + 8), at = new Date((secs - 2082844800) * 1000);
        if (at.getFullYear() < 2000) return null; // not filled in
        const two = n => String(n).padStart(2, '0');
        return `${at.getFullYear()}:${two(at.getMonth() + 1)}:${two(at.getDate())} ${two(at.getHours())}:${two(at.getMinutes())}:${two(at.getSeconds())}`;
      }
    } catch { /* another format: no date */ }
    return null;
  };
  window.Clip = Clip;
})();
