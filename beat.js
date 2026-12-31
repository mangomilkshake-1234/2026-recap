// Finds a song's tempo and first beat, in the browser. findBeat(audioBuffer) returns { bpm, first }.
(() => {
  const RATE = 22050, N = 1024, HOP = 110;

  function fft(re, im) {
    for (let i = 1, j = 0; i < N; i++) {
      let k = N >> 1; for (; j & k; k >>= 1) j ^= k; j ^= k;
      if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
    }
    for (let L = 2; L <= N; L <<= 1) for (let k = 0; k < L / 2; k++) {
      const a = -2 * Math.PI * k / L, c = Math.cos(a), s = Math.sin(a);
      for (let p = k; p < N; p += L) {
        const q = p + L / 2, r = re[q] * c - im[q] * s, m = re[q] * s + im[q] * c;
        re[q] = re[p] - r; im[q] = im[p] - m; re[p] += r; im[p] += m;
      }
    }
  }

  async function findBeat(song) {
    // The first 40 seconds, in mono at a lower rate, are enough
    const secs = Math.min(40, song.duration), off = new OfflineAudioContext(1, Math.ceil(secs * RATE), RATE);
    const src = off.createBufferSource(); src.buffer = song; src.connect(off.destination); src.start();
    const x = (await off.startRendering()).getChannelData(0), n = Math.floor((x.length - N) / HOP), fps = RATE / HOP;
    if (n < fps * 3) return null;

    // How much louder each moment is than the one before, across the spectrum
    const rise = new Float64Array(n), win = Float64Array.from({ length: N }, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / N));
    let prev = null;
    for (let f = 0; f < n; f++) {
      const re = new Float64Array(N), im = new Float64Array(N), m = new Float64Array(400);
      for (let i = 0; i < N; i++) re[i] = x[f * HOP + i] * win[i];
      fft(re, im);
      for (let i = 1; i < 400; i++) { m[i] = Math.log(1 + 100 * Math.hypot(re[i], im[i]) / N); if (prev) rise[f] += Math.max(0, m[i] - prev[i]); }
      prev = m;
    }
    const w = Math.round(fps * 0.25), y = rise.map((v, i) => {
      let s = 0, c = 0; for (let j = Math.max(0, i - w); j < Math.min(n, i + w); j++) { s += rise[j]; c++; }
      return Math.max(0, v - s / c);
    });

    let bpm = 0, best = 0;
    for (let b = 70; b <= 180; b += 0.1) {
      const step = 2 * Math.PI * b / 60 / fps; let c = 0, s = 0;
      for (let i = 0; i < n; i++) { c += y[i] * Math.cos(step * i); s += y[i] * Math.sin(step * i); }
      const score = Math.hypot(c, s); if (score > best) { best = score; bpm = b; }
    }
    if (!best) return null;
    if (Math.abs(bpm - Math.round(bpm)) < 0.25) bpm = Math.round(bpm); // most songs use whole numbers

    const beat = 60 / bpm; let first = 0, top = -1;
    for (let p = 0; p < beat; p += 0.005) {
      let s = 0; for (let t = p; t < secs; t += beat) { const i = Math.round((t - N / 2 / RATE) * fps); if (i > 0 && i < n - 1) s += Math.max(y[i - 1], y[i], y[i + 1]); }
      if (s > top) { top = s; first = p; }
    }
    return { bpm, first };
  }
  window.findBeat = findBeat;
})();
