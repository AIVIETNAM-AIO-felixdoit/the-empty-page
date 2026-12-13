// A page a teacher can hand to a colleague or a publisher.
import { tally } from './ledger.js';

const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function printReport(root, { result, people, title, sample }) {
  const t = tally(result), ideas = result.ideas.filter((x) => !x.off && people[x.id]);
  root.innerHTML = `<h1>${esc(title)}</h1><p>Who is in this chapter, checked with The Empty Page.</p>
  <table><tr><th></th><th>Men</th><th>Women</th><th>Unclear</th></tr>
  <tr><td>People in pictures</td><td>${t.pics.M}</td><td>${t.pics.F}</td><td>${t.pics.U}</td></tr>
  <tr><td>Named people</td><td>${t.named.M}</td><td>${t.named.F}</td><td>${t.named.U}</td></tr>
  <tr><td>Pronouns</td><td>${t.pron.M}</td><td>${t.pron.F}</td><td></td></tr></table>
  <h2>Women to add</h2>${ideas.map((x) => {
    const w = people[x.id];
    return `<article><h3>${esc(w.name)}</h3><p>${esc(w.parts[x.chunk])}</p><p><b>Page ${x.page + 1}, next to:</b> “${esc(x.text.slice(0, 220))}…”</p><p>https://en.wikipedia.org/wiki/${esc(w.title.replace(/ /g, '_'))}</p></article>`;
  }).join('') || '<p>None selected.</p>'}
  <p class="fine">Biographies: Wikipedia, CC BY-SA 4.0. Recorded gender: Wikidata, CC0. ${sample ? 'Chapter: OpenStax, CC BY 4.0, free at openstax.org. ' : ''}Pictures are labelled by how a person is shown, by software that makes mistakes. Check before you quote a number.</p>`;
  print();
}
