// Turns a pixel mask into the outline a pair of scissors would follow.

/** Grow a binary mask by r pixels so the cut keeps clear of the person. */
export function grow(mask, w, h, r) {
  let a = mask;
  for (const horizontal of [true, false]) {
    const b = new Uint8Array(w * h);
    const lines = horizontal ? h : w, len = horizontal ? w : h;
    for (let l = 0; l < lines; l++) {
      let last = -1e9;
      for (let i = 0; i < len; i++) { const k = horizontal ? l * w + i : i * w + l; if (a[k]) last = i; if (i - last <= r) b[k] = 1; }
      last = 1e9;
      for (let i = len - 1; i >= 0; i--) { const k = horizontal ? l * w + i : i * w + l; if (a[k]) last = i; if (last - i <= r) b[k] = 1; }
    }
    a = b;
  }
  return a;
}

/** Keep the largest blob and anything at least a fifth of its size; fill the holes. */
export function clean(mask, w, h) {
  const seen = new Int32Array(w * h), blobs = []; const q = new Int32Array(w * h);
  const flood = (start, want, id) => {
    let n = 0, tail = 0, edge = false; q[tail++] = start; seen[start] = id;
    while (n < tail) {
      const k = q[n++], x = k % w, y = (k / w) | 0;
      if (!x || !y || x === w - 1 || y === h - 1) edge = true;
      for (const [nx, ny] of [[x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]]) {
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx; if (!seen[j] && !!mask[j] === want) { seen[j] = id; q[tail++] = j; }
      }
    }
    return { id, size: tail, edge, want };
  };
  let id = 1;
  for (let k = 0; k < w * h; k++) if (!seen[k]) blobs.push(flood(k, !!mask[k], id++));
  const solid = blobs.filter((b) => b.want); if (!solid.length) return null;
  const max = Math.max(...solid.map((b) => b.size));
  const keep = new Uint8Array(id);
  for (const b of blobs) keep[b.id] = b.want ? (b.size >= max / 5 ? 1 : 0) : (b.edge ? 0 : 1);
  const out = new Uint8Array(w * h);
  for (let k = 0; k < w * h; k++) out[k] = keep[seen[k]];
  return out;
}

function simplify(pts, tol) {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); const [x1, y1] = pts[a], [x2, y2] = pts[b];
    const dx = x2 - x1, dy = y2 - y1, L = Math.hypot(dx, dy); let best = 0, at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = L ? Math.abs(dy * (pts[i][0] - x1) - dx * (pts[i][1] - y1)) / L : Math.hypot(pts[i][0] - x1, pts[i][1] - y1);
      if (d > best) { best = d; at = i; }
    }
    if (best > tol) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

/** Outlines of a mask as closed polygons, in mask pixels. */
export function outlines(mask, w, h, tol = 1.2) {
  const at = (x, y) => x >= 0 && y >= 0 && x < w && y < h && mask[y * w + x];
  const next = new Map(); const key = (x, y) => y * (w + 1) + x;
  const edge = (x0, y0, x1, y1) => { const k = key(x0, y0); if (!next.has(k)) next.set(k, []); next.get(k).push([x1, y1]); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (at(x, y)) {
    if (!at(x, y - 1)) edge(x, y, x + 1, y);
    if (!at(x + 1, y)) edge(x + 1, y, x + 1, y + 1);
    if (!at(x, y + 1)) edge(x + 1, y + 1, x, y + 1);
    if (!at(x - 1, y)) edge(x, y + 1, x, y);
  }
  const loops = [];
  while (next.size) {
    const k0 = next.keys().next().value; let x = k0 % (w + 1), y = (k0 / (w + 1)) | 0; const pts = [[x, y]];
    for (;;) {
      const k = key(x, y), list = next.get(k); if (!list) break;
      const n = list.pop(); if (!list.length) next.delete(k);
      [x, y] = n; pts.push(n); if (x === pts[0][0] && y === pts[0][1]) break;
    }
    if (pts.length > 12) {
      const half = pts.length >> 1; // split so a closed loop has two distinct anchors
      loops.push([...simplify(pts.slice(0, half + 1), tol), ...simplify(pts.slice(half), tol).slice(1, -1)]);
    }
  }
  return loops;
}
