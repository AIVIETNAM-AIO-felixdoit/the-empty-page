export function howItWorks(d) {
  d.innerHTML = `<form method="dialog"><h2>How it works</h2>
  <p>Nobody wants Newton out of the physics book. Cutting him out for a moment shows who else was never in it.</p>
  <h3>Names</h3><p>Each name is looked up in about 25,000 Wikidata records, and the recorded gender is used. A name with no record is counted only when that first name is almost always given to one gender. The rest stay unclear.</p>
  <h3>Pictures</h3><p>One model finds people, one traces their outline and one judges how they are shown. If the caption names the person, the record wins over the picture. Small or doubtful figures are left unclear and are never cut out.</p>
  <h3>Women who fit</h3><p>Every passage is compared with the biographies of 1,631 women in science. You see the passage and the biography side by side, so you can judge the match yourself.</p>
  <h3>Your book stays with you</h3><p>The models run in this browser tab. Your PDF is never uploaded. The first check downloads about 280 MB of models, and your browser keeps them.</p>
  <h3>What it gets wrong</h3><p>A picture can only show how someone is presented, not who they are. Records are incomplete, and people outside the two labels are poorly served by a count like this. Open any page and click a person to correct them.</p>
  <p class="fine">Sample chapters: OpenStax Astronomy, Physics and Chemistry, CC BY 4.0, free at openstax.org. Biographies and portraits: Wikipedia contributors, CC BY-SA 4.0 or as marked on each article. The samples were analysed ahead of time with this same code.</p>
  <button value="">Close</button></form>`;
  d.showModal();
}
