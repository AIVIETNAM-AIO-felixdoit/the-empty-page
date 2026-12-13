// Matches what a passage is about to what a scientist is known for.

export function splitSentences(t) {
  return t.replace(/\b(Dr|Mr|Mrs|Ms|St|vs|etc|e\.g|i\.e|U\.S|[A-Z])\.\s/g, '$1\u2024 ').split(/(?<=[.!?])\s+(?=[A-Z“"(])/).map((s) => s.replace(/\u2024/g, '.'));
}

/** Passages of about three sentences from the running text; exercises and credits are left out. */
export function passages(pages) {
  const out = []; let stop = false;
  pages.forEach((raw, page) => {
    const t = raw.replace(/This OpenStax book is available for free at \S+|Access for free at openstax\.org\.?/g, ' ');
    if (/\b(KEY TERMS|Key Terms|CHAPTER \d+ REVIEW|CHAPTER REVIEW|Chapter Review|Test Prep|Concept Items)\b/.test(t) && page > 2) stop = true;
    if (stop) return;
    const s = splitSentences(t).filter((x) => x.length > 45 && x.length < 600 && !/credit:|openstax|Learning Objectives|Figure \d+\.\d+ [A-Z]/i.test(x) && (x.match(/[a-z]{3,}/g) || []).length > 6);
    for (let i = 0; i < s.length; i += 2) {
      const text = s.slice(i, i + 3).join(' '); 
      // Life stories match other life stories, not the science, so they are skipped.
      if (text.length > 120 && (text.match(/\b(?:he|his|him|she|her)\b/gi) || []).length < 2) out.push({ page, text });
    }
  });
  return out;
}

const STOP = new Set('which their there these those about would could other after first years known where while between through using during'.split(' '));
const keys = (t) => new Set((t.toLowerCase().match(/[a-z]{5,}/g) || []).filter((w) => !STOP.has(w)).map((w) => w.slice(0, 6)));

/** The sentence of a passage that shares most with the biography, to show first. */
export function focus(passage, bio) {
  const b = keys(bio); let best = passage, top = 0;
  for (const s of splitSentences(passage)) {
    let n = 0; for (const k of keys(s)) if (b.has(k)) n++;
    const r = n / Math.sqrt(s.length); if (r > top) { top = r; best = s; }
  }
  return best;
}

/**
 * @param vecs embedded passages (unit length)
 * @param women [{id,name,links,chunks:[start,count]}]
 * @param bank Int8Array of biography vectors, 384 per chunk
 * @param already ids of people the chapter already names
 */
export function suggest(pass, vecs, women, bank, already, want = 6) {
  const D = 384, best = [];
  for (const w of women) {
    if (already.has(w.id)) continue;
    let s = -1, at = 0, chunk = 0;
    for (let c = w.chunks[0]; c < w.chunks[0] + w.chunks[1]; c++) {
      for (let p = 0; p < vecs.length; p++) {
        const v = vecs[p]; let d = 0; const o = c * D;
        for (let i = 0; i < D; i++) d += v[i] * bank[o + i];
        if (d > s) { s = d; at = p; chunk = c - w.chunks[0]; }
      }
    }
    s /= 127;
    best.push({ id: w.id, score: s, rank: s + 0.08 * Math.log10(w.links / 10), pass: at, chunk });
  }
  best.sort((a, b) => b.rank - a.rank);
  const out = [], perPage = {};
  for (const b of best) {
    if (b.score < 0.5 || out.length >= want) break;
    const pg = pass[b.pass].page; if ((perPage[pg] || 0) >= 2) continue;
    perPage[pg] = (perPage[pg] || 0) + 1; out.push({ ...b, page: pg, text: pass[b.pass].text });
  }
  return out;
}
