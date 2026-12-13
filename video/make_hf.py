"""Writes the HyperFrames project in video/hf from the voiceover clip lengths.

python video/make_hf.py
Reads video/vo/NN.wav, video/build/demo-marks.json and video/build/pages.json, and
writes index.html plus one composition per scene.
"""
import json
import shutil
import subprocess
from pathlib import Path

V = Path(__file__).resolve().parent
HF, B = V / "hf", V / "build"
A, C = HF / "assets", HF / "compositions"


def dur(p):
    return float(subprocess.check_output(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(p)]).decode())


lines = [l.strip() for l in (V / "lines.txt").read_text(encoding="utf-8").splitlines() if l.strip()]
vo = []
for i, line in enumerate(lines):
    src, dst = V / "vo" / f"{i + 1:02d}.wav", A / f"vo{i + 1:02d}.wav"
    if not src.exists():  # draft: silence about as long as the line would take
        est = round(len(line.split()) / 2.7 + 0.4, 2)
        subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", "anullsrc=r=24000:cl=mono", "-t", str(est), str(dst)], check=True)
        print("draft line", i + 1, est); vo.append(est); continue
    shutil.copyfile(src, dst); vo.append(round(dur(src), 3))
m = json.loads((B / "demo-marks.json").read_text())
PG = json.loads((B / "pages.json").read_text())
shutil.copyfile(B / "demo.mp4", A / "demo.mp4")

SCENES = [  # id, line numbers, lead-in, tail
    ("intro", [1, 2, 3, 4], 0.8, 4.0),
    ("problem", [5, 6, 7], 0.6, 0.9),
    ("demo", list(range(8, 15)), 0.5, 0.9),
    ("how", [15, 16, 17], 0.6, 1.2),
    ("outro", [18], 1.0, 5.0),
]
GAP, OVERLAP, RATE_MAX = 0.45, 0.6, 1.25

# per demo line: media window, camera (scale, x%, y%), label
SEG = [
    (m["start"], m["open"] + 0.2, (1.0, 50, 50), "A real, open textbook"),
    (m["open"], m["cut"], (1.35, 34, 44), "Caption checked against Wikidata"),
    (m["cut"] - 0.2, m["add"] - 0.3, (1.3, 36, 46), "Men cut out"),
    (m["add"] - 0.2, m["chem"], (1.25, 78, 50), "Vera Rubin, matched to the passage on rotation"),
    (m["chem"], m["quote"], (1.25, 60, 50), "Ida Noddack, on the fission page"),
    (m["quote"], m["fix"], (1.3, 84, 60), "Passage and biography side by side"),
    (m["fix"], m["end"], (1.3, 40, 50), "Every label can be corrected"),
]

timing, vo_abs, t = {}, [], 0.0
for sid, nums, lead, tail in SCENES:
    start = max(0.0, t - OVERLAP) if timing else 0.0
    local = lead + (OVERLAP if timing else 0); cues = []
    for n in nums:
        cues.append((round(local, 3), vo[n - 1])); vo_abs.append((n, round(start + local, 3), vo[n - 1]))
        step = vo[n - 1] + GAP
        if sid == "demo":
            a, b = SEG[n - 8][0], SEG[n - 8][1]; step = max(step, (b - a) / RATE_MAX)
        local += step
    d = local - GAP + tail
    timing[sid] = {"start": round(start, 3), "dur": round(d, 3), "cues": cues}; t = start + d
TOTAL = round(t, 3)

CSS = """@font-face{font-family:'Schib';src:url('assets/fonts/schibsted.woff2') format('woff2');font-weight:400 900}
#root{position:absolute;inset:0;color:#14211d;font-family:'Schib',sans-serif;overflow:hidden}
.mat{position:absolute;inset:-160px;background-color:#17604f;background-image:linear-gradient(#2c7362 3px,transparent 3px),linear-gradient(90deg,#2c7362 3px,transparent 3px),linear-gradient(rgba(44,115,98,.5) 1.5px,transparent 1.5px),linear-gradient(90deg,rgba(44,115,98,.5) 1.5px,transparent 1.5px);background-size:200px 200px,200px 200px,40px 40px,40px 40px}
.sh{filter:drop-shadow(0 2px 2px rgba(0,0,0,.35)) drop-shadow(0 14px 18px rgba(0,0,0,.32))}
.slip{position:absolute;background:#fff;box-shadow:0 2px 3px rgba(0,0,0,.3),0 12px 22px rgba(0,0,0,.28)}
.hi{background:#ffe03a}
.full{position:absolute;inset:0}
"""


def scene(sid, css, body, js):
    T = timing[sid]
    (C / f"{sid}.html").write_text(f"""<template>
  <style>{CSS}{css}</style>
  <div id="root" data-composition-id="{sid}" data-width="1920" data-height="1080">
    <div id="{sid}-wrap" class="full"><div class="mat" id="{sid}-mat"></div>
{body}
    </div>
  </div>
  <script>
    const CUES = {json.dumps(T['cues'])}, D = {T['dur']};
    const tl = gsap.timeline({{ paused: true }});
    const S = (i) => CUES[i][0], E = (i) => CUES[i][0] + CUES[i][1], L = (i) => CUES[i][1];
    const $ = (id) => document.getElementById(id);
    const up = (sel, at, d = 0.7) => tl.fromTo(sel, {{ opacity: 0, y: 34 }}, {{ opacity: 1, y: 0, duration: d, ease: "power3.out" }}, at);
    const words = (id, at, step = 0.08) => {{ const e = $(id); const t = e.textContent.trim().split(/\\s+/); e.innerHTML = t.map((w) => '<span style="display:inline-block;white-space:pre">' + w + ' </span>').join(''); tl.fromTo(e.children, {{ opacity: 0, y: 30 }}, {{ opacity: 1, y: 0, duration: 0.6, ease: "power3.out", stagger: step }}, at); }};
    const count = (id, to, at, d = 1.3) => {{ const n = {{ v: 0 }}; tl.fromTo(n, {{ v: 0 }}, {{ v: to, duration: d, ease: "power2.out", onUpdate: () => ($(id).textContent = Math.round(n.v).toLocaleString("en-US")) }}, at); }};
    if ("{sid}" !== "intro") tl.fromTo("#{sid}-wrap", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.6, ease: "power2.out" }}, 0);
    tl.fromTo("#{sid}-mat", {{ x: 0, y: 0 }}, {{ x: -60, y: -34, duration: D, ease: "sine.inOut" }}, 0);
{js}
    window.__timelines["{sid}"] = tl;
  </script>
</template>
""", encoding="utf-8")


# ---------------------------------------------------------------- intro: three real pages, then the whole chapter
K = 0.66  # page scale in the world
PW, PH, STEP = 1469 * K, 1901 * K, 1469 * K + 70
pages = []
for n, i in enumerate((3, 17, 18)):
    p = PG[str(i)]; x0, y0, x1, y1 = p["man"]; x = n * STEP
    pages.append(f"""<div class="pg" style="left:{x:.1f}px;top:0;width:{PW:.1f}px;height:{PH:.1f}px">
          <img class="sh in-cut" src="assets/p{i}_cut.png"><img id="in-w{n}" class="in-w" src="assets/p{i}_words.png">
          <img id="in-f{n}" class="in-full" src="assets/p{i}.png">
          <img id="in-m{n}" class="in-m" src="assets/p{i}_man.png" style="left:{x0 * K:.1f}px;top:{y0 * K:.1f}px;width:{(x1 - x0) * K:.1f}px">
          <svg viewBox="0 0 {p['w']} {p['h']}"><path id="in-o{n}" d="{p['path']}"/></svg></div>""")
wall = "".join(f'<img class="sh" id="in-t{i}" src="assets/t{i:02d}.png" style="left:{(i % 10) * 186 + 33}px;top:{(i // 10) * 250 + 40}px">' for i in range(30))
scene("intro", """
#in-cam{position:absolute;left:0;top:0;transform-origin:0 0}
.pg{position:absolute}.pg img{position:absolute;left:0;top:0;width:100%;display:block}.pg svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible}
.pg path{fill:none;stroke:#14211d;stroke-width:6;stroke-linejoin:round}
#in-count{position:absolute;left:1180px;top:250px;width:620px}
.cn{display:flex;align-items:baseline;gap:22px;padding:14px 34px 18px;margin-bottom:22px;background:#fff;box-shadow:0 2px 3px rgba(0,0,0,.3),0 14px 24px rgba(0,0,0,.3)}
.cn b{font-size:150px;line-height:1;font-weight:850;letter-spacing:-.04em;min-width:190px;font-variant-numeric:tabular-nums}.cn span{font-size:46px;font-weight:650}
#in-wall img{position:absolute;width:170px}
#in-two{position:absolute;left:0;right:0;bottom:60px;display:flex;justify-content:center;gap:34px}
#in-two div{background:#ffe03a;padding:20px 40px 24px;font-size:54px;font-weight:780;box-shadow:0 12px 24px rgba(0,0,0,.3)}#in-two div+div{background:#fff}
#in-title{position:absolute;left:0;top:0;width:1920px;height:1080px}
#in-sub{position:absolute;left:0;right:0;top:800px;text-align:center;font-size:52px;font-weight:650;color:#fff}
""", f"""
      <div id="in-cam">{''.join(pages)}</div>
      <div id="in-count"><div class="cn" id="in-c0"><b id="in-n0">0</b><span>portraits</span></div><div class="cn" id="in-c1"><b id="in-n1">0</b><span>men’s names</span></div><div class="cn" id="in-c2"><b id="in-n2">0</b><span>he, him, his</span></div></div>
      <div id="in-wall" class="full">{wall}</div>
      <div id="in-two"><div id="in-a">2 women named</div><div id="in-b">0 women pictured</div></div>
      <svg id="in-title" viewBox="0 0 1920 1080"><defs><mask id="in-mask"><rect width="1920" height="1080" fill="#fff"/><text id="in-tx" x="960" y="560" text-anchor="middle" font-family="Schib" font-weight="880" font-size="188" letter-spacing="-8" fill="#000">The Empty Page</text></mask></defs>
        <g id="in-card" style="filter:drop-shadow(0 3px 3px rgba(0,0,0,.4)) drop-shadow(0 20px 26px rgba(0,0,0,.35))"><rect x="170" y="300" width="1580" height="400" fill="#fff" mask="url(#in-mask)"/></g></svg>
      <div id="in-sub">See who your textbook leaves out.</div>
""", f"""
    const K = {K}, STEP = {STEP:.1f};
    // camera: page n, with the portrait at (cx, cy) on screen
    const cam = (n, s, cx, cy, px, py) => ({{ scale: s, x: cx - (n * STEP + px) * s, y: cy - py * s }});
    const P = [[485, 288], [484, 658], [485, 832]];
    const at = (n, s, cx = 600, cy = 480) => cam(n, s, cx, cy, P[n][0], P[n][1]);
    tl.fromTo("#in-cam", at(0, 0.92, 960, 420), {{ ...at(0, 1.06, 960, 440), duration: S(1) + 0.4, ease: "sine.inOut" }}, 0);
    const trace = (n, t, d) => {{ const p = $("in-o" + n), q = p.getTotalLength(); tl.fromTo(p, {{ strokeDasharray: q, strokeDashoffset: q, opacity: 1 }}, {{ strokeDashoffset: 0, duration: d, ease: "power1.inOut" }}, t); tl.fromTo(p, {{ opacity: 1 }}, {{ opacity: 0, duration: 0.4, ease: "power2.out", immediateRender: false }}, t + d); }};
    const fall = (n, t) => {{
      tl.fromTo("#in-f" + n, {{ opacity: 1 }}, {{ opacity: 0, duration: 0.3, ease: "power1.out" }}, t);
      tl.fromTo("#in-m" + n, {{ y: 0, rotation: 0, scale: 1 }}, {{ y: -26, rotation: -2, scale: 1.05, duration: 0.5, ease: "power2.out" }}, t);
      tl.fromTo("#in-m" + n, {{ y: -26, rotation: -2, scale: 1.05 }}, {{ y: 1250, rotation: n % 2 ? 24 : -20, duration: 1.25, ease: "power2.in", immediateRender: false }}, t + 0.5);
    }};
    const go = (to, t, d) => tl.to("#in-cam", {{ ...to, duration: d, ease: "power2.inOut" }}, t);
    trace(0, S(1) - 0.3, L(1) + 0.1); fall(0, E(1) - 0.1);
    go(at(0, 1.12, 620, 470), S(1) + 0.4, L(1));
    [0, 1, 2].forEach((i) => tl.fromTo("#in-c" + i, {{ opacity: 0, x: 60 }}, {{ opacity: 1, x: 0, duration: 0.7, ease: "power3.out" }}, S(2) + [0, 0.27, 0.5][i] * L(2)));
    const st = {{ v: 0 }}; tl.fromTo(st, {{ v: 0 }}, {{ v: 3, duration: 1.8, ease: "none", onUpdate: () => ($("in-n0").textContent = Math.round(st.v)) }}, S(2));
    count("in-n1", 17, S(2) + 0.27 * L(2), 1.2); count("in-n2", 73, S(2) + 0.5 * L(2), 1.7);
    go(at(1, 1.0, 600, 470), S(2) - 0.1, 1.2); trace(1, S(2) + 0.35, 0.8); fall(1, S(2) + 1.05);
    go(at(2, 1.0, 600, 470), S(2) + 1.5, 1.2); trace(2, S(2) + 2.0, 0.8); fall(2, S(2) + 2.7);
    tl.fromTo([0, 1, 2].map((i) => "#in-w" + i), {{ y: 0, opacity: 1 }}, {{ y: 130, opacity: 0, duration: 1.3, ease: "power2.in", stagger: 0.12 }}, S(2) + 0.5 * L(2));
    go({{ ...at(2, 0.86, 560, 640) }}, S(2) + 2.8, Math.max(1.4, L(2) - 2.6));
    const W = S(3) - 0.5;
    tl.fromTo("#in-cam", {{ opacity: 1 }}, {{ opacity: 0, duration: 0.6, ease: "power2.inOut", immediateRender: false }}, W);
    tl.fromTo("#in-count", {{ opacity: 1, x: 0 }}, {{ opacity: 0, x: 80, duration: 0.6, ease: "power2.in" }}, W - 0.1);
    for (let i = 0; i < 30; i++) tl.fromTo("#in-t" + i, {{ opacity: 0, y: 60, scale: 1.25 }}, {{ opacity: 1, y: 0, scale: 1, duration: 0.8, ease: "power3.out" }}, W + 0.1 + i * 0.022);
    tl.fromTo("#in-wall", {{ scale: 1 }}, {{ scale: 1.035, duration: L(3) + 1.4, ease: "sine.inOut" }}, W);
    up("#in-a", S(3) + 0.1); up("#in-b", S(3) + L(3) * 0.5);
    const T = E(3) + 0.35;
    tl.fromTo("#in-wall", {{ opacity: 1 }}, {{ opacity: 0, duration: 0.7, ease: "power2.inOut", immediateRender: false }}, T);
    tl.fromTo("#in-two", {{ opacity: 1, y: 0 }}, {{ opacity: 0, y: 40, duration: 0.5, ease: "power2.in" }}, T);
    tl.fromTo("#in-title", {{ opacity: 0, y: -90, rotation: -2 }}, {{ opacity: 1, y: 0, rotation: 0, duration: 0.8, ease: "expo.out" }}, T + 0.3);
    tl.fromTo("#in-card", {{ scale: 1, transformOrigin: "50% 46%" }}, {{ scale: 1.035, duration: D - T - 0.3, ease: "sine.inOut" }}, T + 0.3);
    words("in-sub", T + 0.9);
""")

# ---------------------------------------------------------------- problem
strip = lambda k, off: "".join(f'<img class="sh" src="assets/t{(i + off) % 30:02d}.png" style="left:{i * 290}px">' for i in range(11))
scene("problem", """
.row{position:absolute;left:-200px;height:330px}.row img{position:absolute;top:0;width:262px}
#pb-r1{top:-50px}#pb-r2{top:790px}
#pb-h{position:absolute;left:210px;right:210px;top:338px;padding:56px 70px 62px;font-size:84px;line-height:1.12;font-weight:800;letter-spacing:-.025em;text-align:center;background:#fff;box-shadow:0 2px 3px rgba(0,0,0,.35),0 24px 40px rgba(0,0,0,.35)}
#pb-dots{position:absolute;left:110px;top:120px;width:1000px;height:840px}
#pb-st{position:absolute;left:1200px;top:170px;width:620px;color:#fff}
#pb-st b{display:block;font-size:190px;line-height:.95;font-weight:860;letter-spacing:-.045em;font-variant-numeric:tabular-nums}#pb-st span{font-size:46px;font-weight:650}
#pb-n1{font-variant-numeric:normal!important}#pb-l2{margin-top:34px}#pb-l3{margin-top:44px;background:#ffe03a;color:#14211d;padding:22px 30px 26px;font-size:42px;font-weight:720;line-height:1.2}
#pb-src{margin-top:22px;font-size:28px;color:#cfe3dc}
#pb-q{position:absolute;left:250px;top:250px;width:1420px;padding:60px 80px 70px;background:#fff;box-shadow:0 24px 40px rgba(0,0,0,.35)}
#pb-q p{font-size:50px;line-height:1.5;margin:0}#pb-mk{background:linear-gradient(#ffe03a,#ffe03a) no-repeat 0 60%/0 88%}
#pb-n{position:absolute;left:1370px;top:610px;width:360px;height:250px;background:#ffe03a;box-shadow:0 14px 24px rgba(0,0,0,.35);font-weight:800;font-size:60px;line-height:1.1;padding:38px}
""", f"""
      <div id="pb-one" class="full"><div class="row" id="pb-r1">{strip(0, 0)}</div><div class="row" id="pb-r2">{strip(1, 14)}</div><div id="pb-h">Girls learn who science belongs to from pages like these.</div></div>
      <div id="pb-two" class="full"><canvas id="pb-dots" width="1000" height="840"></canvas>
        <div id="pb-st"><div id="pb-l1"><b id="pb-n1">0</b><span>school textbooks</span></div><div id="pb-l2"><b id="pb-n2">0</b><span>countries</span></div><div id="pb-l3">Women and girls were underrepresented</div><div id="pb-src">Crawfurd, Saintis-Miller and Todd, PLOS ONE, 2024</div></div></div>
      <div id="pb-three" class="full"><div id="pb-q"><p>The first reported nuclear fission occurred in 1939 when three German scientists, Lise Meitner, Otto Hahn, and Fritz Strassman, bombarded uranium-235 atoms with slow-moving neutrons <span id="pb-mk">that split the U-238 nuclei into smaller fragments…</span></p></div><div id="pb-n">Who is missing here?</div></div>
""", """
    tl.fromTo("#pb-r1", { x: 0 }, { x: -620, duration: S(1) + 1, ease: "sine.inOut" }, 0);
    tl.fromTo("#pb-r2", { x: -620 }, { x: 0, duration: S(1) + 1, ease: "sine.inOut" }, 0);
    words("pb-h", S(0) + 0.1, 0.1);
    tl.fromTo("#pb-h", { scale: 1 }, { scale: 1.025, duration: S(1), ease: "sine.inOut" }, 0);
    const a = S(1) - 0.35;
    tl.fromTo("#pb-one", { opacity: 1 }, { opacity: 0, duration: 0.6, ease: "power2.inOut" }, a);
    tl.fromTo("#pb-two", { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.inOut" }, a);
    // one sheet of paper for every book in the study
    const cv = $("pb-dots"), c = cv.getContext("2d"), N = 1255, cols = 42, gx = 1000 / cols, gy = 28;
    const paint = (v) => { c.clearRect(0, 0, 1000, 840); for (let i = 0; i < N; i++) { const p = Math.max(0, Math.min(1, v * 1.25 * N - i) ); const q = Math.max(0, Math.min(1, (v * (N + 260) - i) / 260)); if (q <= 0) continue; const e = 1 - Math.pow(1 - q, 3); const x = (i % cols) * gx + 2, y = Math.floor(i / cols) * gy + 2 - (1 - e) * 60; c.globalAlpha = e; c.fillStyle = "#fff"; c.fillRect(x, y, 17, 22); c.fillStyle = "#b9c9c3"; c.fillRect(x + 3, y + 5, 11, 2); c.fillRect(x + 3, y + 10, 11, 2); c.fillRect(x + 3, y + 15, 7, 2); } c.globalAlpha = 1; };
    const pv = { v: 0 }; paint(0); tl.fromTo(pv, { v: 0 }, { v: 1, duration: Math.min(5.5, L(1) * 0.8), ease: "power1.inOut", onUpdate: () => paint(pv.v) }, S(1) - 0.1);
    up("#pb-l1", S(1)); count("pb-n1", 1255, S(1) + 0.1, L(1) * 0.42); up("#pb-l2", S(1) + L(1) * 0.46); count("pb-n2", 34, S(1) + L(1) * 0.46, 1.2); up("#pb-l3", S(1) + L(1) * 0.68); up("#pb-src", S(1) + L(1) * 0.74);
    tl.fromTo("#pb-two", { scale: 1 }, { scale: 1.025, duration: S(2) - a, ease: "sine.inOut" }, a);
    const b = S(2) - 0.35;
    tl.fromTo("#pb-two", { opacity: 1 }, { opacity: 0, duration: 0.6, ease: "power2.inOut", immediateRender: false }, b);
    tl.fromTo("#pb-three", { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.inOut" }, b);
    tl.fromTo("#pb-q", { y: 60 }, { y: 0, duration: 0.8, ease: "power3.out" }, b);
    tl.fromTo("#pb-mk", { backgroundSize: "0% 88%" }, { backgroundSize: "100% 88%", duration: 1.4, ease: "power2.inOut" }, S(2) + L(2) * 0.36);
    tl.fromTo("#pb-n", { opacity: 0, y: -80, rotation: 9, scale: 1.15 }, { opacity: 1, y: 0, rotation: 2.4, scale: 1, duration: 0.7, ease: "expo.out" }, S(2) + L(2) * 0.55);
    tl.fromTo("#pb-three", { scale: 1 }, { scale: 1.03, duration: D - b, ease: "sine.inOut" }, b);
""")

# ---------------------------------------------------------------- demo: the real app, one clip per line
vids, caps, js = [], [], []
cues = timing["demo"]["cues"]; Dd = timing["demo"]["dur"]
for i, ((a, b, (s, x, y), label), (c0, _)) in enumerate(zip(SEG, cues)):
    t0 = 0 if i == 0 else c0 - 0.3
    t1 = (cues[i + 1][0] - 0.3 if i + 1 < len(cues) else Dd)
    need = t1 - t0 + (0.35 if i + 1 < len(cues) else 0); rate = min(RATE_MAX, max(0.6, (b - a) / need))
    vids.append(f'<div class="dw" id="dw{i}"><video id="dv{i}" class="clip dmv" src="assets/demo.mp4" data-start="{t0:.3f}" data-duration="{need:.3f}" data-media-start="{a:.3f}" data-playback-rate="{rate:.4f}" data-track-index="{2 + i % 2}" muted playsinline></video></div>')
    caps.append(f'<div class="dmc" id="dc{i}"><span>{label}</span></div>')
    if i: js.append(f'    tl.fromTo("#dw{i}", {{ opacity: 0 }}, {{ opacity: 1, duration: 0.35, ease: "power1.inOut" }}, {t0:.3f});')
    ox, oy = 810 - 1620 * x / 100, 506 - 1012 * y / 100
    lim = lambda v, full: max(-(s - 1) * full / 2, min((s - 1) * full / 2, v))
    js.append(f'    tl.to("#dm-cam", {{ scale: {s}, x: {lim(ox * s, 1620):.1f}, y: {lim(oy * s, 1012):.1f}, duration: 1.5, ease: "power2.inOut" }}, {t0 + 0.1:.3f});')
    s *= 1.045  # keep drifting while the app holds still
    js.append(f'    tl.to("#dm-cam", {{ scale: {s:.4f}, x: {lim(ox * s, 1620):.1f}, y: {lim(oy * s, 1012):.1f}, duration: {t1 - t0 - 1.5:.3f}, ease: "sine.inOut" }}, {t0 + 1.6:.3f});')
    js.append(f'    tl.fromTo("#dc{i}", {{ opacity: 0, y: 40, rotation: 3 }}, {{ opacity: 1, y: 0, rotation: -1, duration: 0.7, ease: "expo.out" }}, {t0 + 0.9:.3f});')
    js.append(f'    tl.fromTo("#dc{i}", {{ opacity: 1 }}, {{ opacity: 0, duration: 0.4, ease: "power2.in", immediateRender: false }}, {t1 - 0.45:.3f});')
scene("demo", """
#dm-frame{position:absolute;left:150px;top:34px;width:1620px;height:1012px;overflow:hidden;background:#fff;border-radius:10px;box-shadow:0 3px 4px rgba(0,0,0,.4),0 26px 50px rgba(0,0,0,.42)}
#dm-cam,.dw{position:absolute;inset:0;transform-origin:50% 50%}
.dmv{position:absolute;left:0;top:0;width:1620px;height:1012px;object-fit:cover}
.dmc{position:absolute;left:96px;bottom:70px;z-index:5}
#dc3{bottom:auto;top:84px}
.dmc span{display:inline-block;background:#ffe03a;padding:20px 34px 24px;font-size:42px;font-weight:760;box-shadow:0 2px 3px rgba(0,0,0,.3),0 12px 22px rgba(0,0,0,.35)}
""", f"""
      <div id="dm-frame"><div id="dm-cam">{''.join(vids)}</div></div>
      {''.join(caps)}
""", "\n".join(js) + """
    tl.fromTo("#dm-frame", { y: 60, scale: 0.96 }, { y: 0, scale: 1, duration: 0.9, ease: "expo.out" }, 0);
""")

# ---------------------------------------------------------------- how
p = PG["17"]; bx, by, bw, bh = p["box"]; HK = 0.86
scene("how", f"""
#hw-pg{{position:absolute;left:-20px;top:-330px;width:{1469 * HK:.0f}px;height:{1901 * HK:.0f}px}}#hw-pg img{{position:absolute;width:100%}}#hw-pg svg{{position:absolute;inset:0;width:100%;height:100%;overflow:visible}}
#hw-clip{{position:absolute;left:0;top:0;width:1250px;height:1080px;transform-origin:40% 60%}}
#hw-list{{position:absolute;left:1190px;top:128px;width:660px}}
.st{{background:#fff;padding:20px 30px 24px;margin-bottom:18px;box-shadow:0 2px 3px rgba(0,0,0,.3),0 12px 20px rgba(0,0,0,.28)}}
.st b{{display:block;font-size:44px;font-weight:800;letter-spacing:-.015em;line-height:1.15}}.st span{{font-size:30px;color:#55655f}}
#hw-s4{{background:#ffe03a}}#hw-s4 span{{color:#14211d}}
#hw-tag{{position:absolute;left:500px;top:690px;background:#14211d;color:#fff;padding:14px 24px 17px;font-size:34px;font-weight:700}}
#hw-two{{position:absolute;inset:0}}
#hw-tab{{position:absolute;left:310px;top:170px;width:1300px;height:740px;background:#fff;border-radius:18px;box-shadow:0 30px 60px rgba(0,0,0,.4);overflow:hidden}}
#hw-bar{{height:84px;background:#e3eae7;padding:16px 0 0 30px}}#hw-bar div{{display:inline-block;background:#fff;border-radius:14px 14px 0 0;padding:14px 40px 20px;font-size:30px;font-weight:700}}
#hw-up{{position:absolute;left:80px;top:170px}}#hw-up b{{display:block;font-size:330px;line-height:.9;font-weight:870;letter-spacing:-.05em}}#hw-up span{{font-size:50px;font-weight:700}}
.ok{{position:absolute;left:640px;font-size:46px;font-weight:700;background:#eef3f1;padding:24px 34px 28px;width:570px}}
#hw-three{{position:absolute;inset:0}}
#hw-fig{{position:absolute;left:210px;top:210px;width:940px;background:#fff;padding:34px;box-shadow:0 24px 44px rgba(0,0,0,.4)}}#hw-fig img{{display:block;width:100%}}#hw-fig svg{{position:absolute;left:34px;top:34px}}
#hw-nc{{position:absolute;left:1240px;top:330px;width:520px}}#hw-nc div{{background:#fff;padding:30px 40px 36px;box-shadow:0 14px 26px rgba(0,0,0,.35);font-size:44px;font-weight:700;line-height:1.2}}#hw-nc div:first-child{{background:#8a5cf0;color:#fff;font-size:84px;font-weight:840;margin-bottom:22px;letter-spacing:-.02em}}
""", f"""
      <div id="hw-one" class="full"><div id="hw-clip"><div id="hw-pg"><img class="sh" src="assets/p17.png"><svg viewBox="0 0 {p['w']} {p['h']}"><rect id="hw-box" x="{bx:.0f}" y="{by:.0f}" width="{bw:.0f}" height="{bh:.0f}" fill="none" stroke="#ffe03a" stroke-width="10"/><path id="hw-out" d="{p['path']}" fill="rgba(255,224,58,.28)" stroke="#14211d" stroke-width="7" stroke-linejoin="round"/></svg><img id="hw-w" src="assets/p17_words.png" style="background:none"></div></div>
        <div id="hw-tag">90% shown as a man</div>
        <div id="hw-list"><div class="st" id="hw-s0"><b>Find people</b><span>DETR</span></div><div class="st" id="hw-s1"><b>Trace the outline</b><span>SlimSAM</span></div><div class="st" id="hw-s2"><b>Judge how they are shown</b><span>CLIP</span></div><div class="st" id="hw-s3"><b>Read names</b><span>BERT, then 25,000 Wikidata records</span></div><div class="st" id="hw-s4"><b>Match passages to women</b><span>MiniLM, 1,631 biographies</span></div></div></div>
      <div id="hw-two"><div id="hw-tab"><div id="hw-bar"><div>The Empty Page</div></div><div id="hw-up"><b>0</b><span>pages uploaded</span></div><div class="ok" id="hw-k1" style="top:190px">No account</div><div class="ok" id="hw-k2" style="top:330px">No API key</div><div class="ok" id="hw-k3" style="top:470px">Your book stays here</div></div></div>
      <div id="hw-three"><div id="hw-fig"><img src="assets/unclear.png"><svg id="hw-us"></svg></div><div id="hw-nc"><div id="hw-x1">Not clear</div><div id="hw-x2">Never cut out, never counted as a man or a woman</div></div></div>
""", """
    const L0 = L(0), at = [0.12, 0.27, 0.37, 0.52, 0.66].map((q) => S(0) + q * L0);
    at.forEach((t, i) => tl.fromTo("#hw-s" + i, { opacity: 0, x: 70 }, { opacity: 1, x: 0, duration: 0.7, ease: "power3.out" }, t));
    const draw = (id, t, d) => { const e = $(id), q = e.getTotalLength(); tl.fromTo(e, { strokeDasharray: q, strokeDashoffset: q }, { strokeDashoffset: 0, duration: d, ease: "power1.inOut" }, t); };
    draw("hw-box", at[0], 0.9); draw("hw-out", at[1], 1.2); tl.fromTo("#hw-out", { fillOpacity: 0 }, { fillOpacity: 1, duration: 0.6, ease: "power2.out" }, at[1] + 1.0);
    tl.fromTo("#hw-box", { opacity: 1 }, { opacity: 0, duration: 0.5, ease: "power2.out", immediateRender: false }, at[1] + 0.8);
    tl.fromTo("#hw-tag", { opacity: 0, scale: 0.85 }, { opacity: 1, scale: 1, duration: 0.6, ease: "expo.out" }, at[2] + 0.2);
    tl.fromTo("#hw-w", { opacity: 0, y: 0 }, { opacity: 1, y: -12, duration: 0.8, ease: "power2.out" }, at[3]);
    tl.fromTo("#hw-w", { filter: "drop-shadow(0 0 0 rgba(0,0,0,0))" }, { filter: "drop-shadow(0 12px 8px rgba(0,0,0,.45))", duration: 0.8, ease: "power2.out" }, at[3]);
    tl.fromTo("#hw-clip", { scale: 1, y: 0 }, { scale: 1.06, y: -60, duration: S(1), ease: "sine.inOut" }, 0);
    const a = S(1) - 0.35;
    tl.fromTo("#hw-one", { opacity: 1 }, { opacity: 0, duration: 0.6, ease: "power2.inOut" }, a);
    tl.fromTo("#hw-two", { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.inOut" }, a);
    tl.fromTo("#hw-tab", { y: 70, scale: 0.96 }, { y: 0, scale: 1.02, duration: 1.2, ease: "expo.out" }, a);
    up("#hw-up", S(1) + 0.1); up("#hw-k3", S(1) + L(1) * 0.3); up("#hw-k1", S(1) + L(1) * 0.55); up("#hw-k2", S(1) + L(1) * 0.78);
    tl.fromTo("#hw-two", { scale: 1 }, { scale: 1.025, duration: S(2) - a, ease: "sine.inOut" }, a);
    const b = S(2) - 0.35;
    tl.fromTo("#hw-two", { opacity: 1 }, { opacity: 0, duration: 0.6, ease: "power2.inOut", immediateRender: false }, b);
    tl.fromTo("#hw-three", { opacity: 0 }, { opacity: 1, duration: 0.6, ease: "power2.inOut" }, b);
    tl.fromTo("#hw-fig", { y: 60, rotation: -2 }, { y: 0, rotation: -0.6, duration: 0.9, ease: "power3.out" }, b);
    const U = UNCLEAR; const sv = $("hw-us"); sv.setAttribute("viewBox", "0 0 " + U.w + " " + U.h); sv.setAttribute("width", 872); sv.setAttribute("height", 872 * U.h / U.w);
    U.paths.forEach((d, i) => { const e = document.createElementNS("http://www.w3.org/2000/svg", "path"); e.setAttribute("d", d); e.setAttribute("fill", "rgba(138,92,240,.25)"); e.setAttribute("stroke", "#8a5cf0"); e.setAttribute("stroke-width", U.w / 200); sv.appendChild(e); const q = e.getTotalLength(); tl.fromTo(e, { strokeDasharray: q, strokeDashoffset: q, fillOpacity: 0 }, { strokeDashoffset: 0, fillOpacity: 1, duration: 1.1, ease: "power1.inOut" }, S(2) + 0.3 + i * 0.25); });
    up("#hw-x1", S(2) + L(2) * 0.45); up("#hw-x2", S(2) + L(2) * 0.68);
    tl.fromTo("#hw-three", { scale: 1 }, { scale: 1.03, duration: D - b, ease: "sine.inOut" }, b);
""".replace("UNCLEAR", (B / "unclear.json").read_text()))

# ---------------------------------------------------------------- outro
q = PG["3"]; x0, y0, x1, y1 = q["man"]; OK = 0.62
scene("outro", f"""
#ou-pg{{position:absolute;left:190px;top:70px;width:{1469 * OK:.0f}px;height:{1901 * OK:.0f}px}}#ou-pg img{{position:absolute;width:100%;left:0;top:0}}
#ou-man{{left:{x0 * OK:.1f}px!important;top:{y0 * OK:.1f}px!important;width:{(x1 - x0) * OK:.1f}px!important}}
#ou-note{{position:absolute;left:730px;top:420px;width:400px;background:#ffe03a;padding:34px 36px 42px;box-shadow:0 2px 3px rgba(0,0,0,.3),0 18px 28px rgba(0,0,0,.38)}}#ou-note b{{display:block;font-size:62px;font-weight:840;line-height:1.02;letter-spacing:-.02em}}#ou-note span{{display:block;margin-top:14px;font-size:32px;font-weight:600;line-height:1.25}}
#ou-r{{position:absolute;left:1210px;top:330px;width:640px;color:#fff}}#ou-t{{font-size:110px;line-height:.98;font-weight:870;letter-spacing:-.04em}}#ou-s{{margin-top:32px;font-size:44px;font-weight:650;line-height:1.25}}#ou-u{{margin-top:44px;font-size:30px;font-weight:600;color:#ffe03a;white-space:nowrap}}#ou-h{{margin-top:10px;font-size:28px;color:#cfe3dc}}
""", """
      <div id="ou-pg"><img class="sh" src="assets/p3_cut.png"><img id="ou-w" src="assets/p3_words.png"><img id="ou-man" src="assets/p3_man.png"></div>
      <div id="ou-note"><b>Vera Rubin</b><span>Showed that galaxies rotate too fast for the matter we can see</span></div>
      <div id="ou-r"><div id="ou-t">The Empty Page</div><div id="ou-s">Check the book on your desk.</div><div id="ou-u">github.com/AIVIETNAM-AIO-felixdoit<br>/the-empty-page</div><div id="ou-h">InnovateHER Hackathon 2026</div></div>
""", """
    tl.fromTo("#ou-pg", { y: 90 }, { y: 0, duration: 1.0, ease: "power3.out" }, 0);
    tl.fromTo("#ou-man", { y: 900, rotation: 18, opacity: 1 }, { y: 0, rotation: 0, duration: 1.3, ease: "power3.out" }, 0.5);
    tl.fromTo("#ou-w", { y: 120, opacity: 0 }, { y: 0, opacity: 1, duration: 1.1, ease: "power3.out" }, 0.8);
    tl.fromTo("#ou-note", { opacity: 0, y: -110, rotation: 12, scale: 1.2 }, { opacity: 1, y: 0, rotation: 2, scale: 1, duration: 0.8, ease: "expo.out" }, S(0) + L(0) * 0.55);
    tl.fromTo("#ou-note", { rotation: 2 }, { rotation: 3.2, duration: 3, ease: "sine.inOut", immediateRender: false }, S(0) + L(0) * 0.55 + 0.85);
    const e = E(0); words("ou-t", e - 0.1, 0.1); up("#ou-s", e + 0.5); up("#ou-u", e + 0.9); up("#ou-h", e + 1.1);
    tl.fromTo("#outro-wrap", { scale: 1 }, { scale: 1.03, duration: D, ease: "sine.inOut" }, 0);
""")

# ---------------------------------------------------------------- root
hosts = "\n".join(f'      <div id="{s}" data-composition-id="{s}" data-composition-src="compositions/{s}.html" data-start="{timing[s]["start"]}" data-duration="{timing[s]["dur"]}" data-track-index="{k % 2}" data-track-kind="graphics" data-width="1920" data-height="1080" style="z-index:{k + 1}"></div>' for k, (s, *_x) in enumerate(SCENES))
audios = "\n".join(f'      <audio id="vo{n:02d}" class="clip" src="assets/vo{n:02d}.wav" data-start="{s}" data-duration="{d}" data-track-index="4" data-volume="1"></audio>' for n, s, d in vo_abs)
(HF / "index.html").write_text(f"""<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=1920, height=1080" />
    <script src="https://cdn.jsdelivr.net/npm/gsap@3.15.0/dist/gsap.min.js"></script>
    <style>
      * {{ margin: 0; padding: 0; box-sizing: border-box; }}
      html, body {{ width: 1920px; height: 1080px; overflow: hidden; background: #17604f; }}
      #root {{ width: 100%; height: 100%; position: relative; }}
    </style>
  </head>
  <body>
    <div id="root" data-composition-id="main" data-start="0" data-duration="{TOTAL}" data-width="1920" data-height="1080">
{hosts}
{audios}
    </div>
    <script>
      window.__timelines["main"] = gsap.timeline({{ paused: true }});
    </script>
  </body>
</html>
""", encoding="utf-8")
(B / "timing.json").write_text(json.dumps({"total": TOTAL, "scenes": timing, "vo": vo_abs}, indent=1))
print("total", TOTAL, {s: (timing[s]["start"], timing[s]["dur"]) for s in timing})
