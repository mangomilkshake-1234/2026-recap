// Finds the person in a photo and returns them on a transparent background.
// Runs in a worker so the page stays responsive. The photo is never uploaded:
// only the library and the model are downloaded, then kept by the browser.
//   Transformers.js (Apache 2.0), MODNet (Apache 2.0, github.com/ZHKKKe/MODNet)
import { AutoModel, AutoProcessor, RawImage, env } from 'https://cdn.jsdelivr.net/npm/@huggingface/transformers@4.4.0';
env.allowLocalModels = false;

const ID = 'Xenova/modnet', revision = 'fa2fa546052fba4c08921230a26cc69a333fca12';
let ready, shown = -1;
// Only the model file is big enough to be worth reporting
const progress = p => {
  if (p.status !== 'progress' || !p.file?.endsWith('.onnx') || !p.total) return;
  const percent = Math.min(100, Math.floor(p.loaded / p.total * 100));
  if (percent !== shown) postMessage({ percent: shown = percent });
};
const start = () => ready ||= Promise.all([
  // On WebGPU this model leaves holes in people, so it runs on the processor
  AutoModel.from_pretrained(ID, { revision, dtype: 'fp32', device: 'wasm', progress_callback: progress }),
  AutoProcessor.from_pretrained(ID, { revision }),
]).catch(e => { ready = null; throw e; });

// Clear specks that are far from the subject and tiny next to it. Returns the subject's share of the photo.
function clean(a, w, h) {
  const s = 4, W = Math.ceil(w / s), H = Math.ceil(h / s), on = new Uint8Array(W * H), id = new Int32Array(W * H), sizes = [0];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (a[y * w + x] > 20) on[(y / s | 0) * W + (x / s | 0)] = 1;
  for (let i = 0; i < on.length; i++) {
    if (!on[i] || id[i]) continue;
    const n = sizes.length, todo = [i]; sizes.push(0); id[i] = n;
    while (todo.length) {
      const p = todo.pop(), x = p % W, y = p / W | 0; sizes[n]++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const X = x + dx, Y = y + dy, q = Y * W + X;
        if (X >= 0 && Y >= 0 && X < W && Y < H && on[q] && !id[q]) { id[q] = n; todo.push(q); }
      }
    }
  }
  const top = Math.max(...sizes);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (sizes[id[(y / s | 0) * W + (x / s | 0)]] < top * 0.02) a[y * w + x] = 0;
  return top / (W * H);
}

// Soft edges such as hair still carry the old background's colour. Estimate that background
// from the clear pixels nearby and take it back out.
function decontaminate(px, a, w, h) {
  const s = 8, W = Math.ceil(w / s), H = Math.ceil(h / s), levels = [];
  let cur = { W, H, d: new Float32Array(W * H * 4) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x; if (a[i] > 8) continue;
    const q = ((y / s | 0) * W + (x / s | 0)) * 4; for (let c = 0; c < 3; c++) cur.d[q + c] += px[i * 4 + c]; cur.d[q + 3]++;
  }
  while (levels.push(cur), cur.W > 1 || cur.H > 1) {
    const n = { W: Math.ceil(cur.W / 2), H: Math.ceil(cur.H / 2) }; n.d = new Float32Array(n.W * n.H * 4);
    for (let y = 0; y < cur.H; y++) for (let x = 0; x < cur.W; x++) for (let c = 0; c < 4; c++) n.d[((y >> 1) * n.W + (x >> 1)) * 4 + c] += cur.d[(y * cur.W + x) * 4 + c];
    cur = n;
  }
  const behind = (x, y) => { for (const l of levels) { const q = (y * l.W + x) * 4; if (l.d[q + 3] > 0) return [l.d[q] / l.d[q + 3], l.d[q + 1] / l.d[q + 3], l.d[q + 2] / l.d[q + 3]]; x >>= 1; y >>= 1; } return [0, 0, 0]; };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x, k = a[i] / 255; if (k < 0.03 || k > 0.98) continue;
    const b = behind(x / s | 0, y / s | 0), m = Math.max(k, 0.25);
    for (let c = 0; c < 3; c++) px[i * 4 + c] = (px[i * 4 + c] - (1 - m) * b[c]) / m; // clamped by the array
  }
}

onmessage = async ({ data: { id, photo } }) => {
  try {
    const [model, processor] = await start();
    postMessage({ id, started: true });
    const { width: w, height: h } = photo, c = new OffscreenCanvas(w, h), x = c.getContext('2d', { willReadFrequently: true });
    x.drawImage(photo, 0, 0); photo.close();
    const img = x.getImageData(0, 0, w, h), px = img.data;
    const { pixel_values } = await processor(new RawImage(new Uint8ClampedArray(px), w, h, 4).rgb());
    const { output } = await model({ input: pixel_values });
    const a = (await RawImage.fromTensor(output[0].mul(255).to('uint8')).resize(w, h)).data;
    if (clean(a, w, h) < 0.01) return postMessage({ id, cutout: null }); // nobody in this photo
    decontaminate(px, a, w, h);
    for (let i = 0; i < a.length; i++) px[i * 4 + 3] = Math.max(0, a[i] - 12) * 255 / 243;
    x.putImageData(img, 0, 0);
    const cutout = c.transferToImageBitmap(); postMessage({ id, cutout }, [cutout]);
  } catch (e) { postMessage({ id, error: String(e?.message || e) }); }
};
