// Reads a nutrition table on the phone: photo -> clean picture -> text -> numbers.

const at = p => new URL(p, document.baseURI).href;

/* ---------- text -> numbers ---------- */

// Words for each row, without accents. A short word must match exactly, a long one may have a misread letter.
const WORDS = {
  sat: ['verzadigd', 'verzadigde', 'verzadigdevetzuren', 'gesattigt', 'gesattigte', 'saturated', 'saturates', 'satures', 'nasycone', 'насичен', 'насичені', 'насыщен', 'насыщенные'],
  sugar: ['suiker', 'suikers', 'zucker', 'sugar', 'sugars', 'sucre', 'sucres', 'cukry', 'цукри', 'сахар', 'сахара'],
  fibre: ['vezel', 'vezels', 'voedingsvezel', 'voedingsvezels', 'ballaststoffe', 'fibre', 'fibres', 'fiber', 'blonnik', 'клітковина', 'клетчатка'],
  carbs: ['koolhydraten', 'koolhydraat', 'kohlenhydrate', 'carbohydrate', 'carbohydrates', 'carbs', 'glucides', 'weglowodany', 'вуглеводи', 'углеводы'],
  protein: ['eiwit', 'eiwitten', 'eiweiss', 'eiweib', 'protein', 'proteins', 'proteine', 'proteines', 'bialko', 'білки', 'білок', 'белки', 'белок'],
  salt: ['zout', 'salz', 'salt', 'sel', 'sol', 'сіль', 'соль'],
  fat: ['vet', 'vetten', 'fett', 'fat', 'fats', 'graisses', 'grasses', 'lipides', 'tluszcz', 'жири', 'жиры'],
  energy: ['energie', 'energy', 'energia', 'energiewaarde', 'brennwert', 'energetique', 'енергія', 'енергетична', 'энергия', 'энергетическая', 'kcal', 'kj'],
};
const ORDER = ['sat', 'sugar', 'energy', 'fibre', 'carbs', 'protein', 'salt', 'fat'];

function distance(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = [...Array(b.length + 1).keys()];
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}
const plainText = s => s.toLowerCase().replace(/ß/g, 'ss').normalize('NFD').replace(/[\u0300-\u036f]/g, m => m === '\u0306' || m === '\u0308' ? m : '').normalize('NFC').replace(/ł/g, 'l').replace(/[äöüëï]/g, c => ({ ä: 'a', ö: 'o', ü: 'u', ë: 'e', ï: 'i' })[c]);
const like = (w, k) => w === k || (k.length >= 5 && distance(w, k, k.length >= 9 ? 2 : 1) <= (k.length >= 9 ? 2 : 1));

function rowKind(line) {
  const words = plainText(line).replace(/[^\p{L}]+/gu, ' ').trim().split(' ').filter(w => w.length > 1);
  for (const kind of ORDER) if (words.some(w => WORDS[kind].some(k => like(w, k)))) return kind;
  return null;
}

// "7,0 g" -> [{v:7, unit:'g'}]. Percent values are dropped. Letters that look like digits are repaired inside numbers.
function numbers(line) {
  // The value stands after the last real word, so digits inside a misread name do not count.
  const words = [...line.matchAll(/(?<!\p{L})(?!kcal|keal|heal)\p{L}{3,}/giu)], w = words[words.length - 1], tail = w ? line.slice(w.index + w[0].length) : line;
  const t = (/\d|\b[oO]\s*g\b/.test(tail) ? tail : line).replace(/[.·•…_]{2,}/g, ' ').replace(/(?<![\p{L}\d])S(?=\d)/gu, '5').replace(/k[eaocl]{1,3}l\b|heal\b/gi, 'kcal').replace(/(^|\s)[oO](?=\s*g\b)/g, '$10').replace(/(?<![\d.,])(\d{1,2}) (\d)(?=\s*g\b)/g, '$1.$2').replace(/(\d)\s*[.,]\s*(?=\d)/g, '$1.').replace(/(?<=\d)[oO](?=[\d.,\s]|g\b)|(?<=[\d.])[oO]\b|\b[oO](?=[.,]\d)/g, '0').replace(/(?<=[\d.])[lI|](?=[\d.\s])/g, '1');
  return [...t.matchAll(/(<\s*)?(?<![\p{L}\d.])(\d+(?:\.\d+)?)\s*(kcal|kj|mg|ml|%|g)?/giu)].filter(m => m[3] !== '%').map(m => {
    const unit = (m[3] || '').toLowerCase(), v = parseFloat(m[2]);
    return { v: unit === 'mg' ? v / 1000 : v, raw: m[2], unit };
  });
}

// What a number may really have been. A misread "g" looks like 9, 8 or 6, and small commas get lost:
// "56.09" -> 56.0, "709" -> 7.0, "334 g" -> 33.4, "00 g" -> 0.0.
function options(n) {
  const out = [], dot = n.raw.includes('.');
  const add = (v, cost) => { if (v >= 0 && v <= 100) { const o = out.find(o => o.v === v); if (!o) out.push({ v, cost }); else o.cost = Math.min(o.cost, cost); } };
  const shapes = (raw, cost) => {
    if (raw.includes('.')) return add(parseFloat(raw), cost);
    if (/^0\d+$/.test(raw)) return add(parseFloat('0.' + raw.slice(1)), cost);
    add(parseInt(raw, 10), cost);
    if (raw.length > 1) add(parseInt(raw, 10) / 10, cost + 1);
  };
  shapes(n.raw, 0);
  const cut = n.raw.slice(0, -1);
  if ((!n.unit || /\.\d[98]$/.test(n.raw)) && /[9865]$/.test(n.raw) && /\d$/.test(cut)) shapes(cut, dot ? (n.raw.split('.')[1].length === 2 ? -.5 : 1.5) : .5);
  return out;
}

function energy(list, out) {
  const near = (kj, kcal) => kcal > 0 && Math.abs(kj / 4.184 - kcal) / kcal < .04;
  let kcal = list.find(n => n.unit === 'kcal')?.v ?? null, kj = list.find(n => n.unit === 'kj')?.v ?? null;
  if (kcal === null || kj === null || !near(kj, kcal)) {
    // The pair where kJ is 4.184 times kcal proves itself, also when a unit was misread.
    const all = list.filter(n => n.unit !== 'g').flatMap(n => /^[17]\d{2,3}$/.test(n.raw) ? [n.v, +n.raw.slice(1)] : [n.v]);  // a "/" before the kcal can look like 1 or 7
    pair: for (const a of all) for (const b of all) if (a > b && b >= 5 && near(a, b)) { kj = a; kcal = b; break pair; }
  }
  if (kcal === null && kj !== null && kj < 3900) { kcal = Math.round(kj / 4.184); out.fromKj = true; }
  if (kcal !== null && kcal <= 950) { out.kcal = kcal; if (kj !== null && near(kj, kcal)) out.kj = kj; }
}

export function parseLabel(text) {
  const lines = String(text || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
  const out = { unit: /(per|pro|pour|je|na|на)\s*100\s*m\s*[l1i]/i.test(text) && !/100\s*g/i.test(text) ? 'ml' : 'g' };
  const found = {}, waiting = [], loose = [], power = [];
  for (const line of lines) {
    if (/100\s*(g|gr|gram|gramm|grammes|ml|9|m1)\b/i.test(line) && !/kcal|kj/i.test(line) && !['fat', 'carbs', 'protein'].includes(rowKind(line))) continue;  // "per 100 g" header
    const kind = rowKind(line), n = numbers(line);
    if (kind === 'energy' || n.some(x => x.unit === 'kcal' || x.unit === 'kj')) { power.push(...n); continue; }
    if (kind && n.length && !found[kind]) found[kind] = n[0];
    else if (kind && !n.length && !found[kind]) waiting.push(kind);
    else if (!kind && n.length === 1) loose.push(n[0]);
  }
  // Some readers give all names first and then all numbers: match them in order.
  const open = waiting.filter((k, i) => !found[k] && waiting.indexOf(k) === i);
  if (open.length && loose.length === open.length) open.forEach((k, i) => { found[k] = loose[i]; });
  energy(power, out);

  // Fat, carbs, protein and fibre must give the kcal on the label. Choose the reading that fits best.
  const main = ['fat', 'carbs', 'protein', 'fibre'].filter(k => found[k]);
  const sets = main.map(k => options(found[k])).map(o => o.length ? o : [{ v: null, cost: 0 }]);
  let best = null;
  const E = { fat: 9, carbs: 4, protein: 4, fibre: 2 };
  (function walk(i, pick, cost) {
    if (i === main.length) {
      const have = k => main.includes(k) && pick[main.indexOf(k)] !== null;
      const sum = main.reduce((a, k, j) => a + (pick[j] || 0) * E[k], 0), grams = pick.reduce((a, v) => a + (v || 0), 0);
      let score = cost + (grams > 102 ? 20 : 0);
      if (out.kcal != null && have('fat') && have('carbs') && have('protein')) score += Math.abs(sum - out.kcal) / Math.max(12, out.kcal * .04);
      if (!best || score < best.score) best = { score, pick };
      return;
    }
    for (const o of sets[i]) walk(i + 1, [...pick, o.v], cost + o.cost);
  })(0, [], 0);
  main.forEach((k, i) => { if (best.pick[i] !== null) out[k] = best.pick[i]; });
  // These rows have no sum that proves them. When more than one reading is possible, leave the field empty instead of guessing.
  const lost = main.filter((k, i) => best.pick[i] !== null && !found[k].raw.includes('.') && best.pick[i] !== parseInt(found[k].raw, 10));
  const always = lost.length > 1 || main.some((k, i) => found[k].raw.includes('.') && best.pick[i] >= 10);  // this label prints "62,0", never "62"
  const sure = (n, max) => {
    const fits = v => v <= max ? v : null;
    if (n.raw.includes('.')) return fits(options(n).sort((a, b) => a.cost - b.cost)[0].v);
    const digits = !n.unit && n.raw.length > 1 && /[9865]$/.test(n.raw) ? n.raw.slice(0, -1) : n.raw;
    if (digits.length === 1) return fits(+digits);
    if (digits[0] === '0') return fits(parseFloat('0.' + digits.slice(1)));
    const whole = +digits, tenth = whole / 10;
    return always || whole > max ? fits(tenth) : null;
  };
  if (found.sat) { const v = sure(found.sat, (out.fat ?? 100) + .05); if (v !== null) out.sat = v; }
  if (found.sugar) { const v = sure(found.sugar, (out.carbs ?? 100) + .05); if (v !== null) out.sugar = v; }
  if (found.salt) { const n = found.salt, cut = !n.unit && n.raw.split('.')[1]?.length > 1 && /[9865]$/.test(n.raw) ? n.raw.slice(0, -1) : n.raw, v = /^0\d+$/.test(cut) ? parseFloat('0.' + cut.slice(1)) : parseFloat(cut); if (cut.includes('.') || /^0/.test(cut)) out.salt = v; }
  out.count = ['kcal', 'fat', 'sat', 'carbs', 'sugar', 'fibre', 'protein', 'salt'].filter(k => out[k] != null).length;
  return out;
}

/* ---------- photo -> clean black text on white ---------- */

export function clean(source, box) {
  const scale = Math.min(3, Math.max(.4, 1700 / box.w)), W = Math.round(box.w * scale), H = Math.min(2600, Math.round(box.h * scale));
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d', { willReadFrequently: true });
  g.imageSmoothingQuality = 'high';
  g.drawImage(source, box.x, box.y, box.w, box.h, 0, 0, W, H);
  const img = g.getImageData(0, 0, W, H), d = img.data, n = W * H;
  // Shadows and coloured packs: compare each point with the average around it, in the colour channel with the clearest text.
  const R = Math.max(12, Math.round(W / 45));
  let win = null;
  for (const ch of [0, 1, 2]) {
    const sum = new Float64Array((W + 1) * (H + 1));
    for (let y = 0, i = ch; y < H; y++) { let r = 0; for (let x = 0; x < W; x++, i += 4) { r += d[i]; sum[(y + 1) * (W + 1) + x + 1] = sum[y * (W + 1) + x + 1] + r; } }
    const diff = new Float32Array(n);
    let s2 = 0, s3 = 0;
    for (let y = 0; y < H; y++) {
      const y0 = Math.max(0, y - R), y1 = Math.min(H, y + R + 1);
      for (let x = 0; x < W; x++) {
        const x0 = Math.max(0, x - R), x1 = Math.min(W, x + R + 1);
        const m = (sum[y1 * (W + 1) + x1] - sum[y0 * (W + 1) + x1] - sum[y1 * (W + 1) + x0] + sum[y0 * (W + 1) + x0]) / ((y1 - y0) * (x1 - x0));
        const v = d[(y * W + x) * 4 + ch] - m; diff[y * W + x] = v; s2 += v * v; s3 += v * v * v;
      }
    }
    const sd = Math.sqrt(s2 / n) || 1;
    if (!win || sd > win.sd) win = { sd, diff, light: s3 > 0 };
  }
  const gain = 255 / (3.2 * win.sd), sign = win.light ? -1 : 1;  // light text on a dark pack is turned around
  for (let i = 0; i < n; i++) { const t = win.diff[i] * sign, v = t > -.9 * win.sd ? 255 : Math.max(0, 255 + t * gain); d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255; }
  g.putImageData(img, 0, 0);
  return straighten(c);
}

// Text lines are straight when the rows of the picture are either full of ink or empty.
function straighten(c) {
  const w = 600, h = Math.max(1, Math.round(c.height * w / c.width)), t = document.createElement('canvas'); t.width = w; t.height = h;
  const g = t.getContext('2d', { willReadFrequently: true }); g.drawImage(c, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data, pts = [];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (d[(y * w + x) * 4] < 150) pts.push(x - w / 2, y);
  const score = deg => { const k = Math.tan(deg * Math.PI / 180), rows = new Float32Array(h + w); for (let i = 0; i < pts.length; i += 2) rows[Math.round(pts[i + 1] - pts[i] * k + w / 2)]++; let s = 0; for (let i = 1; i < rows.length; i++) { const e = rows[i] - rows[i - 1]; s += e * e; } return s; };
  let best = 0, top = score(0);
  for (let a = -12; a <= 12; a += .5) { const s = score(a); if (s > top) { top = s; best = a; } }
  for (let a = best - .4; a <= best + .41; a += .1) { const s = score(a); if (s > top) { top = s; best = a; } }
  if (Math.abs(best) < .15) return c;
  const o = document.createElement('canvas'); o.width = c.width; o.height = c.height;
  const q = o.getContext('2d'); q.fillStyle = '#fff'; q.fillRect(0, 0, o.width, o.height); q.imageSmoothingQuality = 'high';
  q.translate(o.width / 2, o.height / 2); q.rotate(-best * Math.PI / 180); q.drawImage(c, -c.width / 2, -c.height / 2);
  return o;
}

// A table has long rows: "Fat ............... 1,8 g". The reader misses small commas in them.
// So find the letters, drop dotted rows and lines, and set each number next to its name.
export function compact(c, capital = 34) {
  const W = c.width, H = c.height, d = c.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, W, H).data;
  const ink = new Uint8Array(W * H), id = new Int32Array(W * H), stack = new Int32Array(W * H), parts = [];
  for (let i = 0; i < ink.length; i++) ink[i] = d[i * 4] < 150 ? 1 : 0;
  for (let i = 0; i < ink.length; i++) {
    if (!ink[i] || id[i]) continue;
    const n = parts.length + 1, b = { x0: W, y0: H, x1: 0, y1: 0, n: 0, id: n };
    let top = 0; stack[top++] = i; id[i] = n;
    while (top) {
      const q = stack[--top], x = q % W, y = (q - x) / W; b.n++;
      if (x < b.x0) b.x0 = x; if (x > b.x1) b.x1 = x; if (y < b.y0) b.y0 = y; if (y > b.y1) b.y1 = y;
      for (let yy = Math.max(0, y - 1); yy <= Math.min(H - 1, y + 1); yy++) for (let xx = Math.max(0, x - 1); xx <= Math.min(W - 1, x + 1); xx++) { const k = yy * W + xx; if (ink[k] && !id[k]) { id[k] = n; stack[top++] = k; } }
    }
    b.w = b.x1 - b.x0 + 1; b.h = b.y1 - b.y0 + 1; b.cy = (b.y0 + b.y1) / 2; parts.push(b);
  }
  const tall = parts.filter(b => b.h >= 9 && b.h <= H * .25 && b.w <= b.h * 3 && b.n > 12).map(b => b.h).sort((a, b) => a - b);
  if (tall.length < 12) return c;
  const h = tall[Math.floor(tall.length * .6)];                       // height of a normal letter
  let keep = parts.filter(b => b.n > Math.max(3, h * h * .008) && !(b.w > h * 6 && b.h < h * .8) && b.h < h * 3.2);
  const small = keep.filter(b => b.w < h * .42 && b.h < h * .42).sort((a, b) => a.x0 - b.x0), dots = new Set();
  for (const a of small) {                                             // four or more dots in a row are only decoration
    if (dots.has(a)) continue;
    const row = [a];
    for (const b of small) { const z = row[row.length - 1]; if (b.x0 > z.x1 && b.x0 - z.x1 < h * 1.1 && Math.abs(b.cy - z.cy) < h * .22) row.push(b); }
    if (row.length > 3) row.forEach(b => dots.add(b));
  }
  keep = keep.filter(b => !dots.has(b));
  const rows = [];
  for (const b of keep.filter(b => b.h > h * .5).sort((a, b) => a.cy - b.cy)) { const q = rows.find(q => Math.abs(q.cy - b.cy) < h * .55); if (q) { q.p.push(b); q.cy += (b.cy - q.cy) / q.p.length; } else rows.push({ cy: b.cy, p: [b] }); }
  for (const b of keep.filter(b => b.h <= h * .5)) { const q = rows.reduce((m, q) => !m || Math.abs(q.cy - b.cy) < Math.abs(m.cy - b.cy) ? q : m, null); if (q && Math.abs(q.cy - b.cy) < h * 1.05) q.p.push(b); }
  const lines = rows.filter(q => q.p.length > 1).sort((a, b) => a.cy - b.cy).map(q => {
    q.p.sort((a, b) => a.x0 - b.x0);
    const groups = [];
    for (const b of q.p) { const g = groups[groups.length - 1]; if (g && b.x0 - g.x1 < h * 1.5) { g.x1 = Math.max(g.x1, b.x1); g.y0 = Math.min(g.y0, b.y0); g.y1 = Math.max(g.y1, b.y1); g.ids.add(b.id); } else groups.push({ x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, ids: new Set([b.id]) }); }
    return { cy: q.cy, groups };
  });
  if (!lines.length) return c;
  const k = capital / h, gap = Math.round(h * 1.3), step = Math.round(h * 2.3), pad = Math.round(h);
  const width = Math.max(...lines.map(l => l.groups.reduce((a, g) => a + g.x1 - g.x0 + 1 + gap, 0))) + pad * 2, height = lines.length * step + pad * 2;
  const flat = document.createElement('canvas'); flat.width = width; flat.height = height;
  const g = flat.getContext('2d'), out = g.createImageData(width, height); out.data.fill(255);
  lines.forEach((l, i) => {
    let x = pad; const mid = pad + i * step + Math.round(step / 2);
    for (const q of l.groups) {
      for (let y = Math.max(0, q.y0 - 1); y <= Math.min(H - 1, q.y1 + 1); y++) for (let xx = Math.max(0, q.x0 - 1); xx <= Math.min(W - 1, q.x1 + 1); xx++) {
        const s = y * W + xx, t = (Math.round(mid + y - l.cy) * width + x + xx - q.x0) * 4;
        if (t < 0 || t >= out.data.length || (id[s] && !q.ids.has(id[s]))) continue;
        const v = d[s * 4]; if (v < out.data[t]) out.data[t] = out.data[t + 1] = out.data[t + 2] = v;
      }
      x += q.x1 - q.x0 + 1 + gap;
    }
  });
  g.putImageData(out, 0, 0);
  const o = document.createElement('canvas'); o.width = Math.round(width * k); o.height = Math.round(height * k);
  const z = o.getContext('2d'); z.imageSmoothingQuality = 'high'; z.fillStyle = '#fff'; z.fillRect(0, 0, o.width, o.height); z.drawImage(flat, 0, 0, o.width, o.height);
  return o;
}

/* ---------- text reader ---------- */

let lib = null;
const loadLib = () => lib ??= new Promise((ok, no) => {
  const s = document.createElement('script'); s.src = 'vendor/tesseract.min.js'; s.onload = () => ok(window.Tesseract); s.onerror = () => { lib = null; no(new Error('reader')); }; document.head.append(s);
});

export async function readLabel(source, box, { onProgress, signal } = {}) {
  const T = await loadLib();
  if (signal?.aborted) throw new DOMException('', 'AbortError');
  const worker = await T.createWorker(['nld', 'eng'], 1, {
    workerPath: at('vendor/tesseract-worker.min.js'), corePath: at('vendor/tesseract-core-simd-lstm.wasm.js'), langPath: at('vendor'),
    workerBlobURL: false, gzip: true, cacheMethod: 'none', logger: m => { if (m.status === 'recognizing text') onProgress?.(m.progress); },
  });
  const stop = () => worker.terminate();
  signal?.addEventListener('abort', stop, { once: true });
  try {
    await worker.setParameters({ tessedit_pageseg_mode: '6', preserve_interword_spaces: '1' });
    const { data } = await worker.recognize(compact(clean(source, box)));
    return { text: data.text, values: parseLabel(data.text) };
  } finally { signal?.removeEventListener('abort', stop); worker.terminate(); }
}
