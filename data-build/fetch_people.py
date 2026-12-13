"""Build the people index and the women's biographies.

Wikidata (CC0) gives names, recorded gender, dates and fields, through the
QLever mirror because the main endpoint times out on a query this size.
Wikipedia (CC BY-SA 4.0) gives the opening section of each woman's article.

Usage: python fetch_people.py <out_dir>
"""
import json, re, sys, time, urllib.parse, urllib.request, unicodedata
from pathlib import Path

OUT = Path(sys.argv[1]); OUT.mkdir(parents=True, exist_ok=True)
UA = {"User-Agent": "the-empty-page-data-build/1.0"}

# Fields a science textbook draws on. Only these can be suggested.
SCIENCE = {
    "Q169470": "physicist", "Q11063": "astronomer", "Q593644": "chemist", "Q864503": "biologist",
    "Q170790": "mathematician", "Q82594": "computer scientist", "Q752129": "astrophysicist",
    "Q3126128": "geneticist", "Q2919046": "biochemist", "Q2374149": "botanist", "Q350979": "zoologist",
    "Q520549": "geologist", "Q5482740": "programmer", "Q205375": "inventor", "Q11631": "astronaut",
    "Q16742096": "nuclear physicist", "Q15142825": "crystallographer", "Q12119633": "immunologist", "Q19350898": "theoretical physicist", "Q15839134": "ecologist",
    "Q3779582": "microbiologist", "Q1662561": "paleontologist", "Q3546255": "oceanographer",
    "Q2310145": "meteorologist", "Q6337803": "neuroscientist", "Q15634281": "virologist",
}
# Also recognised in text, never suggested.
OTHER = {"Q4964182": "philosopher", "Q81096": "engineer", "Q901": "scientist", "Q1622272": "professor"}
GENDER = {"Q6581072": "F", "Q6581097": "M", "Q1052281": "F"}

QUERY = """PREFIX wdt: <http://www.wikidata.org/prop/direct/>
PREFIX wd: <http://www.wikidata.org/entity/>
PREFIX wikibase: <http://wikiba.se/ontology#>
PREFIX schema: <http://schema.org/>
SELECT ?p ?g ?s ?t (SAMPLE(?d) AS ?dd) (MIN(?b) AS ?bb) (MIN(?e) AS ?ee)
  (GROUP_CONCAT(DISTINCT STR(?o);separator=" ") AS ?oo) WHERE {
  VALUES ?o { %s } ?p wdt:P106 ?o. ?p wdt:P21 ?g. VALUES ?g { %s }
  ?p wikibase:sitelinks ?s. FILTER(?s>=8)
  ?a schema:about ?p. ?a schema:isPartOf <https://en.wikipedia.org/>. ?a schema:name ?t.
  OPTIONAL{?p schema:description ?d. FILTER(lang(?d)="en")}
  OPTIONAL{?p wdt:P569 ?b} OPTIONAL{?p wdt:P570 ?e}
} GROUP BY ?p ?g ?s ?t"""


def get(url, data=None, headers=None, tries=6):
    for k in range(tries):
        try:
            req = urllib.request.Request(url, data=data, headers={**UA, **(headers or {})})
            return json.load(urllib.request.urlopen(req, timeout=120))
        except Exception as e:
            if k == tries - 1:
                raise
            wait = int((getattr(e, "headers", None) or {}).get("Retry-After") or 5 * (k + 1))
            print("retry", e, "waiting", wait, flush=True); time.sleep(min(wait, 90))


def year(v):
    m = re.match(r"(-?)0*(\d+)-", v or "")
    return (-1 if m[1] else 1) * int(m[2]) if m else None


def people():
    q = QUERY % (" ".join("wd:" + o for o in {**SCIENCE, **OTHER}), " ".join("wd:" + g for g in GENDER))
    raw = get("https://qlever.dev/api/wikidata", q.encode(),
              {"Content-Type": "application/sparql-query", "Accept": "application/sparql-results+json"})
    rows = {}
    for b in raw["results"]["bindings"]:
        v = lambda k: b.get(k, {}).get("value", "")
        qid = v("p").rsplit("/", 1)[-1]
        rows[qid] = dict(id=qid, title=v("t"), name=re.sub(r"\s*\(.*?\)$", "", v("t")),
                         g=GENDER[v("g").rsplit("/", 1)[-1]], links=int(v("s")), desc=v("dd"),
                         b=year(v("bb")), d=year(v("ee")),
                         occ=[o.rsplit("/", 1)[-1] for o in v("oo").split()])
    return list(rows.values())


def intros(titles):
    out = {}
    for i in range(0, len(titles), 20):
        batch = titles[i:i + 20]
        u = "https://en.wikipedia.org/w/api.php?" + urllib.parse.urlencode(dict(
            action="query", format="json", formatversion=2, prop="extracts|pageimages", exintro=1,
            explaintext=1, exlimit=20, piprop="thumbnail|name", pithumbsize=240, pilimit=20,
            titles="|".join(batch)))
        q = get(u)["query"]
        back = {n["to"]: n["from"] for n in q.get("normalized", [])}
        for p in q["pages"]:
            out[back.get(p["title"], p["title"])] = p
        if i % 200 == 0:
            print("intros", i, "/", len(titles), flush=True)
        time.sleep(1.2)
    return out


rows = people()
print("people", len(rows), flush=True)
index = sorted((r for r in rows if r["links"] >= 12), key=lambda r: -r["links"])
(OUT / "people.json").write_text(json.dumps(
    [[r["name"], r["g"], r["links"], r["b"], r["id"]] for r in index],
    ensure_ascii=False, separators=(",", ":")), "utf8")

women = [r for r in rows if r["g"] == "F" and r["links"] >= 11 and any(o in SCIENCE for o in r["occ"])]
print("index", len(index), "women", len(women), flush=True)
got = intros([r["title"] for r in women])
bios = []
for r in women:
    p = got.get(r["title"], {})
    text = re.sub(r"\s+", " ", p.get("extract") or "").strip()
    if len(text) < 200:
        continue
    bios.append(dict(id=r["id"], name=r["name"], title=r["title"], desc=r["desc"], b=r["b"], d=r["d"],
                     links=r["links"], fields=[SCIENCE[o] for o in r["occ"] if o in SCIENCE],
                     text=text[:2400], img=(p.get("thumbnail") or {}).get("source"), file=p.get("pageimage")))
(OUT / "women_raw.json").write_text(json.dumps(bios, ensure_ascii=False), "utf8")
print("bios", len(bios), flush=True)
