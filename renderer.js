// Draws the recap video. draw(ctx, t) paints the exact frame for time t (seconds).
// Layout and colours come from kit/: a big centre card with a smaller card on each side.
(() => {
  const W = 1080, H = 1920, TOP = 240; // the kit is 1080x1440, centred in the taller video
  const MAIN = { w: 484, h: 630 }, SIDE = { w: 205, h: 490 }, MID = 610, R = 36;
  const THEMES = {
    dark: { page: '#14171f', sheet: '#1d222c', line: '#394451', ink: '#f5f7fa', soft: '#aeb8c8', button: '#2b3543' },
    light: { page: '#f5f6f3', sheet: '#ffffff', line: '#d1dadf', ink: '#202935', soft: '#697582', button: '#e8edf0' },
  };
  const DRAG = 0.09, TAU = 0.10, SETTLE = DRAG + TAU * 6; // measured from a real share sheet
  const LEAD = 0.29;     // flick starts this long before the beat, so it lands on it
  const RETRACT = 0.17;
  const FONT = '-apple-system, "SF Pro Text", Inter, Roboto, sans-serif';

  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const smooth = v => (v = clamp(v), v * v * (3 - 2 * v));

  // Finger drag speeds up, then the release decays exponentially. Returns 0..1.
  function flick(t) {
    if (t <= 0) return 0;
    if (t >= SETTLE) return 1;
    const a = 0.45, dragArea = DRAG * (1 + a) / 2, total = dragArea + TAU * (1 - Math.exp(-6));
    if (t < DRAG) return (a * t + (1 - a) * t * t / (2 * DRAG)) / total;
    return (dragArea + TAU * (1 - Math.exp(-(t - DRAG) / TAU))) / total;
  }

  function spring(t) {
    if (t <= 0) return 0;
    const w = 17, z = 0.52, d = w * Math.sqrt(1 - z * z);
    return 1 - Math.exp(-z * w * t) * (Math.cos(d * t) + z * w / d * Math.sin(d * t));
  }

  function rr(c, x, y, w, h, r) { c.beginPath(); c.roundRect(x, y, w, h, r); }
  function text(c, s, x, y, size, weight, color, align = 'left') {
    c.font = `${weight} ${size}px ${FONT}`; c.fillStyle = color; c.textAlign = align;
    c.textBaseline = 'alphabetic'; c.fillText(s, x, y);
  }

  // The photo with its subject removed. The hole is filled from surrounding colours,
  // so no double shows behind the subject once it spills out.
  function backPlate(photo, cutout) {
    const k = Math.min(1, 1100 * Recap.quality / Math.max(photo.width, photo.height));
    const w = Math.round(photo.width * k), h = Math.round(photo.height * k);
    const mk = (a, b) => { const c = document.createElement('canvas'); c.width = Math.max(1, a); c.height = Math.max(1, b); return c; };
    const hole = mk(w, h), c = hole.getContext('2d'), grow = Math.max(w, h) * 0.008;
    c.drawImage(photo, 0, 0, w, h); c.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 12; i++) c.drawImage(cutout, Math.cos(i * Math.PI / 6) * grow, Math.sin(i * Math.PI / 6) * grow, w, h);
    const levels = [hole];
    while (Math.max(levels.at(-1).width, levels.at(-1).height) > 4) {
      const p = levels.at(-1), n = mk(p.width >> 1, p.height >> 1);
      n.getContext('2d').drawImage(p, 0, 0, n.width, n.height); levels.push(n);
    }
    const out = mk(w, h), x = out.getContext('2d'); x.imageSmoothingQuality = 'high';
    x.drawImage(photo, 0, 0, w, h);
    for (const l of levels.reverse()) for (let i = 0; i < (l === hole ? 1 : 3); i++) x.drawImage(l, 0, 0, w, h);
    return out;
  }

  // Where the subject sits in its cutout, as fractions: top edge and horizontal centre
  function bounds(cutout) {
    const n = 80, c = document.createElement('canvas'); c.width = c.height = n;
    const x = c.getContext('2d'); x.drawImage(cutout, 0, 0, n, n);
    const d = x.getImageData(0, 0, n, n).data; let top = n, l = n, r = 0;
    for (let i = 0; i < n * n; i++) if (d[i * 4 + 3] > 128) { top = Math.min(top, i / n | 0); l = Math.min(l, i % n); r = Math.max(r, i % n); }
    return { top: top / n, cx: (l + r + 1) / 2 / n };
  }

  // Shrink photos once to the largest size they are drawn at, so 50 of them fit in memory
  function shrink(img, grow = 1) {
    const k = Math.max(MAIN.w / img.width, MAIN.h / img.height) * grow * Recap.quality;
    if (k >= 0.75) return img; // a second copy would cost more memory than it saves
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    const x = c.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(img, 0, 0, c.width, c.height);
    return c;
  }

  // The subject's soft shadow, drawn once at low resolution. It has a 10% margin on each side.
  function shadowOf(cutout) {
    const k = 400 / Math.max(cutout.width, cutout.height), w = cutout.width * k, h = cutout.height * k;
    const c = document.createElement('canvas'); c.width = Math.round(w * 1.2); c.height = Math.round(h * 1.2);
    const x = c.getContext('2d'); x.shadowColor = 'rgba(0,0,0,.55)'; x.shadowBlur = 16; x.shadowOffsetX = 2000;
    x.drawImage(cutout, w * 0.1 - 2000, h * 0.1, w, h);
    return c;
  }

  // Decoding the tiles takes a moment, so wait for Recap.ready before drawing
  const tiles = {};
  const ready = Promise.all(Object.entries(window.TILES).map(async ([theme, svgs]) => {
    tiles[theme] = await Promise.all(svgs.map(async svg => {
      const img = new Image(); img.src = 'data:image/svg+xml,' + encodeURIComponent(svg); await img.decode();
      const c = document.createElement('canvas'); c.width = c.height = 176;
      c.getContext('2d').drawImage(img, 0, 0, 176, 176);
      return c;
    }));
  }));

  // Preparing a photo is slow, so keep the result until its cutout or crop changes
  const done = new WeakMap();
  function prepare(src, pop) {
    const key = [pop, src.zoom, src.focus].join(), old = done.get(src.photo);
    if (old && old.key === key && old.cutout === src.cutout) return { ...old.card, ...src, ...old.made };
    const card = { zoom: 1, focus: [0.5, 0.5], ...src }, made = {};
    if (!src.cutout) made.photo = shrink(src.photo, card.zoom);
    else {
      const b = bounds(src.cutout);
      // A subject low in the frame would never clear the card, so crop in closer
      made.zoom = src.zoom || clamp(1.1 / (pop * (1 - b.top)), 1, 1.4);
      made.focus = src.focus || [b.cx, made.zoom > 1.01 ? 1 : 0.5];
      made.photo = shrink(src.photo, made.zoom * pop * 1.05); made.cutout = shrink(src.cutout, made.zoom * pop * 1.05);
      made.plate = src.plate || backPlate(made.photo, made.cutout);
      made.shadow = shadowOf(made.cutout);
    }
    done.set(src.photo, { key, cutout: src.cutout, card: { zoom: 1, focus: [0.5, 0.5] }, made });
    return { ...card, ...made };
  }

  // An item with a clip (see clip.js) plays it from just before it lands. Its photo stands in at the edges of the strip.
  // items: [{ photo, clip?, cutout?, month, place?, beats?, spill?, anchor?: [x, y], focus?: [x, y], zoom? }]
  // first is the time of the song's first beat, in seconds. Every photo pops on a beat.
  // beats sets how long one photo stays, when it differs from the rest.
  // background fills the space around the sheet: an image or a CSS colour. Leave it out for the kit's own.
  // focus is the point of the photo to keep centred in its card, as fractions.
  function create(items, options = {}) {
    const o = { bpm: 120, beats: 4, first: 0, spill: 1.24, theme: 'dark', labels: ['Share', 'Chat', 'Notes', 'To-do'], ...options };
    const col = THEMES[o.theme], n = items.length;
    const cards = items.map(src => prepare(src, src.spill || o.spill));

    // Cropped to the frame once, centred
    const back = document.createElement('canvas'), bc = back.getContext('2d'), bg = o.background || col.page;
    back.width = W; back.height = H; bc.imageSmoothingQuality = 'high';
    if (typeof bg === 'string') { bc.fillStyle = bg; bc.fillRect(0, 0, W, H); }
    else {
      const k = Math.max(W / bg.width, H / bg.height), w = bg.width * k, h = bg.height * k;
      bc.drawImage(bg, (W - w) / 2, (H - h) / 2, w, h);
    }

    const beat = 60 / o.bpm, hold = cards.map(card => (card.beats || o.beats) * beat), start = [o.first];
    hold.forEach((h, i) => start.push(start[i] + h));
    // Moves speed up when a photo is shown only briefly, so the spill still has time to land
    const pace = h => Math.min(1, h * 0.45 / (LEAD + RETRACT - 0.04));
    const into = hold.map((h, i) => pace(Math.min(h, hold[i - 1] ?? h)));

    // view is the position in the strip: 0 is the first photo centred, 1 the second
    function state(t) {
      let view = 0;
      for (let i = 1; i < n; i++) view += flick((t - start[i]) / into[i] + LEAD);
      const spills = cards.map((_, i) => {
        const q = into[i + 1], end = i < n - 1 ? start[i + 1] - (LEAD + RETRACT - 0.04) * q : Infinity;
        if (t < start[i]) return 0;
        const held = spring((Math.min(t, end) - start[i]) / pace(hold[i]));
        return i < n - 1 ? held * (1 - smooth((t - end) / (RETRACT * q))) : held;
      });
      return { view, spills };
    }

    const clipTime = (i, t) => t - start[i] + 0.2, seen = (i, view) => Math.abs(i - view) < 2.6;
    // Opens the exact video frames for this moment. The export waits for it before each draw.
    async function ready(t) {
      const { view } = state(t);
      await Promise.all(cards.map((card, i) => card.clip && seen(i, view) && card.clip.ready(clipTime(i, t))));
    }

    // Where a card sits when it is d places from the centre. It grows as it arrives.
    function place(d) {
      const a = Math.min(1, Math.abs(d)), w = MAIN.w + (SIDE.w - MAIN.w) * a, h = MAIN.h + (SIDE.h - MAIN.h) * a;
      const off = a * 361.5 + Math.max(0, Math.abs(d) - 1) * 250;
      return { x: W / 2 + Math.sign(d) * off - w / 2, y: MID - h / 2, w, h };
    }

    function fit(card, b) { // cover-fit the photo in its card
      const k = Math.max(b.w / card.photo.width, b.h / card.photo.height) * card.zoom;
      const w = card.photo.width * k, h = card.photo.height * k, [fx, fy] = card.focus;
      return [b.x - clamp(fx * w - b.w / 2, 0, w - b.w), b.y - clamp(fy * h - b.h / 2, 0, h - b.h), w, h];
    }

    function draw(c, t) {
      const { view, spills } = state(t);
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1; c.imageSmoothingEnabled = true; c.imageSmoothingQuality = 'high';
      c.drawImage(back, 0, 0);
      c.translate(0, TOP);
      rr(c, 36, 36, 1008, 1368, 56); c.fillStyle = col.sheet; c.fill();

      // The strip wraps round, so the first and last photos have neighbours too
      c.save(); c.clip();
      const near = Math.round(view);
      cards.forEach((card, i) => { if (card.clip && !seen(i, view)) card.clip.rest(); });
      for (let i = near - 2; i <= near + 2; i++) {
        if (n === 1 && i) continue;
        const card = cards[((i % n) + n) % n], p = spills[i] || 0, b = place(i - view);
        if (b.x > W || b.x + b.w < 0) continue;
        c.save(); rr(c, b.x, b.y, b.w, b.h, R); c.strokeStyle = col.line; c.lineWidth = 2; c.stroke(); c.clip();
        const moving = card.clip && i >= 0 && i < n && card.clip.frame(clipTime(i, t));
        c.drawImage(moving || (card.cutout && p ? card.plate : card.photo), ...fit(card, b));
        if (card.cutout && p) { c.fillStyle = `rgba(0,0,0,${0.28 * clamp(p)})`; c.fillRect(b.x, b.y, b.w, b.h); }
        c.restore();
      }
      c.restore();
      rr(c, 36, 36, 1008, 1368, 56); c.strokeStyle = col.line; c.lineWidth = 2; c.stroke();

      header(c, view); dots(c, view); apps(c);
      cards.forEach((card, i) => { if (card.cutout && spills[i]) spill(c, card, place(i - view), spills[i]); });
    }

    function spill(c, card, b, p) {
      const k = 1 + ((card.spill || o.spill) - 1) * p, g = Math.max(0, p) * 470;
      const [ax, ay] = card.anchor || [0.5, 1], X = b.x + ax * b.w, Y = b.y + ay * b.h;
      c.save();
      // The opening grows up and sideways; the card's bottom edge still holds the subject
      rr(c, b.x - g, b.y - g, b.w + 2 * g, b.h + g, R); c.clip();
      c.translate(X, Y); c.scale(k, k); c.translate(-X, -Y);
      const [fx, fy, fw, fh] = fit(card, b);
      c.globalAlpha = clamp(p) * (o.theme === 'light' ? 0.6 : 1);
      const sy = fy - fh * 0.1 + 19, sh = fh * 1.2;
      c.drawImage(faded(card.shadow, (b.y + b.h - sy) / sh), fx - fw * 0.1, sy, fw * 1.2, sh);
      c.globalAlpha = 1;
      c.drawImage(card.cutout, fx, fy, fw, fh);
      c.restore();
    }

    // Fades the shadow out above the card's bottom edge, so the clip leaves no hard line
    const pad = document.createElement('canvas'), pc = pad.getContext('2d');
    function faded(img, bottom) {
      pad.width = img.width; pad.height = img.height; // also clears it
      pc.drawImage(img, 0, 0);
      const y = bottom * pad.height, g = pc.createLinearGradient(0, y - pad.height * 0.12, 0, y);
      g.addColorStop(0, '#000'); g.addColorStop(1, 'transparent');
      pc.globalCompositeOperation = 'destination-in'; pc.fillStyle = g; pc.fillRect(0, 0, pad.width, pad.height);
      return pad;
    }

    function header(c, view) {
      rr(c, 484, 56, 112, 8, 4); c.fillStyle = col.line; c.fill();
      const near = Math.round(view), card = cards[near], off = view - near;
      c.globalAlpha = 1 - clamp(Math.abs(off) * 2);
      text(c, `1 ${card.month || (card.clip ? 'Video' : 'Photo')} Selected`, 78 - off * 50, 142, 45, 700, col.ink);
      text(c, card.place || 'Location included', 119 - off * 50, 182, 27, 400, col.soft);
      c.translate(-off * 50, 0); c.fill(new Path2D('M80 165 L105 158 L96 183 L91 172 Z')); c.translate(off * 50, 0);
      c.globalAlpha = 1;
      rr(c, 76, 205, 174, 58, 29); c.fillStyle = col.button; c.fill();
      text(c, 'Options', 101, 243, 25, 500, col.ink);
      c.lineCap = c.lineJoin = 'round';
      c.strokeStyle = col.soft; c.lineWidth = 3; c.stroke(new Path2D('M220 223 l10 11 -10 11'));
      rr(c, 940, 104, 64, 64, 22); c.fillStyle = col.button; c.fill();
      c.strokeStyle = col.ink; c.lineWidth = 4; c.stroke(new Path2D('M961 125 l22 22 M983 125 l-22 22'));
    }

    function dots(c, view) { // one per photo
      const gap = Math.min(24, 800 / n);
      for (let i = 0; i < n; i++) {
        const on = clamp(1 - Math.abs(i - view)), x = W / 2 + (i - (n - 1) / 2) * gap;
        c.beginPath(); c.arc(x, 975, 5 + 2 * on, 0, 7);
        c.fillStyle = col.line; c.fill(); c.globalAlpha = on; c.fillStyle = col.ink; c.fill(); c.globalAlpha = 1;
      }
    }

    function apps(c) {
      c.fillStyle = col.line; c.fillRect(76, 1013, 928, 2); c.fillRect(76, 1319, 928, 2);
      tiles[o.theme].forEach((tile, i) => {
        c.drawImage(tile, 103 + i * 233, 1050);
        text(c, o.labels[i], 191 + i * 233, 1270, 26, 500, col.ink, 'center');
      });
    }

    return { draw, ready, state, options: o, duration: start[n] };
  }

  // quality below 1 keeps smaller copies of the photos, for phones
  window.Recap = { create, ready, quality: 1, WIDTH: W, HEIGHT: H, flick, spring };
})();
