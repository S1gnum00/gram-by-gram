// Live barcode scanner and the Open Food Facts lookup.

const FORMATS = ['EAN13', 'EAN8', 'UPCA', 'UPCE'];
let lib = null;
const loadLib = () => lib ??= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = 'vendor/zxing-reader.js';
  s.onload = () => { window.ZXingWASM.prepareZXingModule({ overrides: { locateFile: () => new URL('vendor/zxing_reader.wasm', document.baseURI).href } }); ok(window.ZXingWASM); };
  s.onerror = () => { lib = null; no(new Error('scanner')); };
  document.head.append(s);
});

export const eanOk = s => {
  if (!/^(\d{8}|\d{12}|\d{13})$/.test(s)) return false;
  const a = [...s].map(Number), c = a.pop();
  return (10 - a.reverse().reduce((t, n, i) => t + n * (i % 2 ? 1 : 3), 0) % 10) % 10 === c;
};
// A 12-digit US code and its 13-digit form are the same product.
export const norm = s => { const d = String(s || '').replace(/\D/g, ''); return d.length === 12 ? '0' + d : d; };

export async function findBarcode(source, w, h) {
  const Z = await loadLib(), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
  const look = async (x, y, cw, ch, s) => {
    c.width = Math.round(cw * s); c.height = Math.round(ch * s); g.imageSmoothingQuality = 'high'; g.drawImage(source, x, y, cw, ch, 0, 0, c.width, c.height);
    const code = norm((await Z.readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats: FORMATS, tryHarder: true, maxNumberOfSymbols: 1 })).find(x => x.isValid)?.text);
    return eanOk(code) ? code : null;
  };
  const code = await look(0, 0, w, h, Math.min(1, 3000 / Math.max(w, h)));
  if (code || Math.max(w, h) > 2400) return code;
  for (const [fx, fy] of [[0, 0], [.5, 0], [0, .5], [.5, .5], [.25, .25]]) { const q = await look(w * fx, h * fy, w / 2, h / 2, 3); if (q) return q; }  // a small photo: look closer
  return null;
}

// Runs until a code is seen. stop() ends it and switches the camera off.
export function startScanner(video, onCode, onError) {
  let on = true, stream = null, track = null, last = null;
  const stop = () => { on = false; stream?.getTracks().forEach(t => t.stop()); video.srcObject = null; };
  const ready = (async () => {
    if (!navigator.mediaDevices?.getUserMedia) throw { name: 'NotFoundError' };
    stream = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 } } });
    if (!on) return stop();
    track = stream.getVideoTracks()[0]; video.srcObject = stream; await video.play();
    // Big iPhone lenses can't focus very close, so zoom in a little and hold the pack further away.
    const caps = track.getCapabilities?.() || {};
    if (caps.zoom?.max >= 2) track.applyConstraints({ advanced: [{ zoom: 2 }] }).catch(() => {});
    const Z = await loadLib(), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently: true });
    (async function loop() {
      while (on) {
        const W = video.videoWidth, H = video.videoHeight;
        if (W && !document.hidden) {
          const w = Math.round(W * .9), h = Math.round(H * .6), s = Math.min(1, 1280 / w); c.width = Math.round(w * s); c.height = Math.round(h * s);
          g.drawImage(video, (W - w) / 2, (H - h) / 2, w, h, 0, 0, c.width, c.height);
          try {
            const r = await Z.readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats: FORMATS, tryHarder: true, maxNumberOfSymbols: 1 });
            const code = norm(r.find(x => x.isValid)?.text);
            if (on && eanOk(code)) { if (code === last) { stop(); onCode(code); return; } last = code; }  // seen twice = sure
          } catch (e) { stop(); onError(e); return; }
        }
        await new Promise(r => setTimeout(r, 90));
      }
    })();
    return { torch: !!caps.torch };
  })();
  ready.catch(e => { stop(); onError(e); });
  return { stop, ready, light: v => track?.applyConstraints({ advanced: [{ torch: v }] }).catch(() => {}) };
}

/* ---------- Open Food Facts (needs internet, only for a code that is not saved yet) ---------- */

const n = x => { const v = parseFloat(x); return Number.isFinite(v) && v >= 0 ? Math.round(v * 100) / 100 : null; };

export async function lookup(code, signal) {
  const fields = 'product_name,product_name_en,product_name_nl,brands,quantity,product_quantity,product_quantity_unit,serving_quantity,nutrition_data_per,nutriments,image_front_small_url';
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=${fields}`, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (r.status === 404) return null;
  if (!r.ok) throw { code: 'busy' };
  const j = await r.json(), p = j.product;
  if (!p || j.status === 0) return null;
  const x = p.nutriments || {}, kj = n(x['energy-kj_100g'] ?? x.energy_100g), kcal = n(x['energy-kcal_100g']) ?? (kj === null ? null : Math.round(kj / 4.184));
  return {
    name: String(p.product_name_en || p.product_name || p.product_name_nl || '').slice(0, 80), brand: String(p.brands || '').split(',')[0].trim().slice(0, 60), barcode: code,
    unit: p.product_quantity_unit === 'ml' || p.nutrition_data_per === '100ml' || /\d\s*(ml|cl|l|liter|litre)\b/i.test(p.quantity || '') ? 'ml' : 'g', source: 'database', pack: n(p.product_quantity) || null,
    kcal, kj, fat: n(x.fat_100g), sat: n(x['saturated-fat_100g']), carbs: n(x.carbohydrates_100g), sugar: n(x.sugars_100g), fibre: n(x.fiber_100g), protein: n(x.proteins_100g), salt: n(x.salt_100g),
    image: /^https:\/\/images\.openfoodfacts\.org\//.test(p.image_front_small_url || '') ? p.image_front_small_url : null,
  };
}
export async function picture(url, signal) {
  const r = await fetch(url, { signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
  if (!r.ok) throw new Error('picture');
  return r.blob();
}
