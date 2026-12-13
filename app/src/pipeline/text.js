// Finds people in the text of a page: names that match a Wikidata record,
// full names the language model spotted, and gendered pronouns.

const HE = new Set(['he', 'him', 'his', 'himself']);
const SHE = new Set(['she', 'her', 'hers', 'herself']);

// Surnames that are also everyday words, units or places in a textbook.
// They only count when a first name sits next to them.
const COMMON = new Set(`young black white brown green gray grey stone field wells rice price bell hill wood woods
  may march long short little small large best rich moon star stars sun earth mars venus jupiter saturn ray rays
  light bright ford lake rivers banks baker cook carter smith love good king kings prince pope bishop page post
  law laws day snow frost bush rose berry cherry hall house church park parks west east north south france paris
  london boston cambridge washington berlin holland england ireland lincoln jordan israel chandra spitzer kepler
  cassini webb compton fermi planck apollo mercury newton pascal joule watt kelvin hertz volt weber tesla gauss
  henry coulomb ampere curie becquerel gray sievert bohr mark marks strong power powers wolf fox bird fish lamb
  swan crane finch hawk key keys case cross train iron steel silver gold diamond water waters sands marsh moss
  root roots branch leaf reed cotton wool silk taylor miller mason major sharp blunt hardy savage noble pace
  step steps ward grant chance hope faith grace joy victor arms legs foot head hand hands temple abbey group
  halley andromeda orion pluto ceres messier magellan galileo rosetta huygens hooker palomar wilson university
  college science nature energy force matter mass figure table chapter section example solution april june august
  potter walker turner fisher hunter cooper butler archer porter parker shepherd farmer gardner fuller wright
  more rhodes`
  .split(/\s+/));

// After a name, these words mean the thing, not the person.
const THING_AFTER = /^\s*(?:'s|’s)?\s*(?:space\s+|gamma[- ]ray\s+|x[- ]ray\s+)?(?:telescope|constant|sequence|flow|time|classification|deep field|ultra|observatory|spacecraft|mission|probe|satellite|crater|galaxy|galaxies|units?|scale|number|counter|tube|lab|laboratory|institute|institution|university|prizes?|laureates?|medal|foundation|center|centre|street|city|key|site|scholar|scholars|scholarship|scholarships|catalog|catalogue|center)\b/i;
const UNIT_BEFORE = /(?:\d|×|\bper|\/)\s*$/;

export const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '');
const surnameOf = (n) => {
  const w = fold(n).replace(/,? (?:Jr|Sr|II|III|IV)\.?$/, '').split(/\s+/);
  return w[w.length - 1].toLowerCase();
};

/** Every part of the short name is in the long one, in order: "Anna Draper", "Mary Anna Draper". */
export function sameName(short, long) {
  const a = fold(short).toLowerCase().split(/\s+/), b = fold(long).toLowerCase().split(/\s+/); if (a.length < 2) return false;
  let i = 0; for (const w of b) if (w === a[i]) i++;
  return i === a.length && a.at(-1) === b.at(-1);
}

export function buildIndex(rows) {
  const full = new Map(), first = new Map(), bySur = new Map();
  for (const [name, g, links, born, id] of rows) {
    const p = { name, g, links, born, id };
    const key = fold(name).toLowerCase();
    if (!full.has(key)) full.set(key, p);
    const parts = key.split(/\s+/); // "Henrietta Leavitt" for Henrietta Swan Leavitt
    if (parts.length === 3 && links >= 20 && !/^(de|du|van|von|der|la|le|of|al|el|ibn|the)$/.test(parts[1])) {
      const short = `${parts[0]} ${parts[2]}`; if (!full.has(short)) full.set(short, p);
    }
    const s = surnameOf(name);
    if (!bySur.has(s)) bySur.set(s, []);
    bySur.get(s).push(p);
    const f = key.split(/\s+/)[0];
    if (f.length > 2 && key.includes(' ')) {
      const c = first.get(f) || { F: 0, M: 0 };
      c[g]++; first.set(f, c);
    }
  }
  return { full, first, bySur };
}

// How sure can a first name make us? Only says something when the records
// are nearly unanimous; everything else stays "unclear".
export function givenNameLean(index, word) {
  const c = index.first.get(fold(word).toLowerCase());
  if (!c || c.F + c.M < 4) return null;
  const f = c.F / (c.F + c.M);
  return f >= 0.95 ? 'F' : f <= 0.02 ? 'M' : null;
}

const NAME_RUN = /\b[A-ZÀ-ÖØ-Þ][\p{L}'’-]*\.?(?:\s+(?:(?:de|du|van|von|der|la|le|di|da|al|el|ibn)\s+)*[A-ZÀ-ÖØ-Þ][\p{L}'’-]*\.?){0,4}/gu;

/**
 * @param {string} text one page of text
 * @param {object} index from buildIndex
 * @param {{start:number,end:number}[]} spotted person spans from the NER model
 */
export function findInText(text, index, spotted = []) {
  const hits = [], taken = [];
  const free = (a, b) => !taken.some(([x, y]) => a < y && b > x);
  const add = (h) => { hits.push(h); taken.push([h.start, h.end]); };

  // 1. Full names with a record.
  for (const m of text.matchAll(NAME_RUN)) {
    const words = [...m[0].matchAll(/\S+/g)].map((w) => ({ w: w[0], at: m.index + w.index }));
    for (let i = 0; i < words.length; i++) {
      for (let j = words.length; j > i + 1; j--) {
        const a = words[i].at, b = words[j - 1].at + words[j - 1].w.length;
        const raw = text.slice(a, b).replace(/(?:'s|’s)$/, '').replace(/[.,]$/, '');
        const norm = fold(raw).toLowerCase().replace(/\s+/g, ' ');
        let p = index.full.get(norm);
        if (!p) { // "Edwin P. Hubble" or "Vesto M. Slipher"
          const w = norm.split(' ');
          if (w.length > 2) {
            const bare = w.filter((x, k) => k === 0 || k === w.length - 1 || !/^[a-z]\.?$/.test(x)).join(' ');
            p = index.full.get(bare);
          }
        }
        if (p && free(a, a + raw.length) && !THING_AFTER.test(text.slice(a + raw.length, a + raw.length + 40))) {
          add({ start: a, end: a + raw.length, kind: 'name', text: raw, g: p.g, id: p.id, name: p.name, why: 'record' });
          i = j - 1; break;
        }
      }
    }
  }
  // 2. People the model spotted who have no record.
  for (const { start, end } of spotted) {
    // The model sometimes stops inside a word: "Knell" for Kneller.
    const s = { start, end: end + (/[\p{L}]$/u.test(text.slice(start, end)) ? /^[\p{L}-]*/u.exec(text.slice(end))[0].length : 0) };
    const raw = text.slice(s.start, s.end);
    if (!free(s.start, s.end) || raw.trim().length < 3) continue;
    const w = raw.trim().split(/\s+/);
    if (w.length < 2) continue;
    if (THING_AFTER.test(text.slice(s.end, s.end + 40))) continue;
    const g = givenNameLean(index, w[0]);
    add({ start: s.start, end: s.end, kind: 'name', text: raw, g: g || 'U', id: null, name: raw.trim(), why: g ? 'first name' : 'no record' });
  }
  return hits;
}

/** Surnames alone ("Hubble discovered...") once the full name is known in the chapter. */
export function findSurnames(text, known, hits) {
  const taken = hits.map((h) => [h.start, h.end]);
  const out = [];
  for (const m of text.matchAll(/\b[A-ZÀ-ÖØ-Þ][\p{L}-]{2,}/gu)) {
    const a = m.index, word = m[0], b = a + word.length;
    const p = known.get(fold(word).toLowerCase());
    if (!p || taken.some(([x, y]) => a < y && b > x)) continue;
    if (THING_AFTER.test(text.slice(b, b + 40)) || UNIT_BEFORE.test(text.slice(Math.max(0, a - 3), a))) continue;
    out.push({ start: a, end: b, kind: 'name', text: word, g: p.g, id: p.id, name: p.name, why: p.why || 'record' });
  }
  return out;
}

/** Famous surnames that appear without a full name anywhere in the chapter. */
export function famousSurname(word, index) {
  const s = fold(word).toLowerCase();
  if (COMMON.has(s) || s.length < 4) return null;
  const list = index.bySur.get(s);
  if (!list) return null;
  const top = list[0], next = list[1];
  if (top.links < 90) return null;
  if (next && next.links > top.links * 0.6) return null;
  return top;
}

export function findPronouns(text) {
  const out = [];
  for (const m of text.matchAll(/\b[A-Za-z]+\b/g)) {
    const w = m[0].toLowerCase();
    const g = HE.has(w) ? 'M' : SHE.has(w) ? 'F' : null;
    if (g && m[0] !== 'HE' && m[0] !== 'HIS') out.push({ start: m.index, end: m.index + m[0].length, kind: 'pronoun', text: m[0], g });
  }
  return out;
}

export function analyseChapterText(pages, index, spottedByPage = []) {
  const perPage = pages.map((t, i) => findInText(t, index, spottedByPage[i] || []));
  // "Annie Cannon" later in a chapter about Annie Jump Cannon is the same person.
  const all = perPage.flat(), recorded = all.filter((h) => h.id);
  for (const h of all) if (!h.id) {
    const q = recorded.find((r) => sameName(h.name, r.name)); if (q) Object.assign(h, { g: q.g, id: q.id, name: q.name, why: 'record' });
  }
  const known = new Map();
  const note = (h) => {
    const s = surnameOf(h.name);
    const cur = known.get(s);
    if (cur && cur.name !== h.name) { // two people share it: keep only if they agree
      if (cur.g !== h.g) known.set(s, { ...cur, g: 'U', id: null });
      return;
    }
    known.set(s, { g: h.g, id: h.id, name: h.name, why: h.why });
  };
  perPage.flat().forEach(note);
  for (const t of pages) {
    for (const m of t.matchAll(/\b[A-ZÀ-ÖØ-Þ][\p{L}-]{3,}/gu)) {
      const s = fold(m[0]).toLowerCase();
      if (known.has(s)) continue;
      const p = famousSurname(m[0], index);
      if (p && /[a-z]\s+$|[(,]\s*$/.test(t.slice(Math.max(0, m.index - 3), m.index))) known.set(s, { ...p, why: 'record' });
    }
  }
  return pages.map((t, i) => [...perPage[i], ...findSurnames(t, known, perPage[i]), ...findPronouns(t)]
    .sort((a, b) => a.start - b.start));
}
