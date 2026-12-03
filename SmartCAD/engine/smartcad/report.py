"""Drawing overlay (SVG per floor) and the HTML summary + validation report."""
from __future__ import annotations

import html
import json
import math
from collections import Counter

PALETTE = ["#2563eb", "#16a34a", "#d97706", "#9333ea", "#0891b2", "#dc2626", "#65a30d", "#c026d3", "#0d9488", "#ea580c", "#4f46e5", "#059669"]
TYPE_COL = {"Standard": "#64748b", "Accessible": "#2563eb", "EV": "#16a34a", "VIP": "#a16207", "Reserved": "#9333ea", "Motorcycle": "#0891b2"}
SEV_COL = {"error": "#dc2626", "warning": "#d97706", "review": "#c026d3", "info": "#2563eb"}


def overlay_svg(drw, bays, net, findings, standalone=True):
    fl = drw.floor
    x0, y0, x1, y1 = drw.bounds()
    for l in net.links:
        if l.floor == fl:
            for x, y, _ in l.coords:
                x0, y0, x1, y1 = min(x0, x), min(y0, y), max(x1, x), max(y1, y)
    m = 6
    x0, y0, x1, y1 = x0 - m, y0 - m, x1 + m, y1 + m
    W, H = x1 - x0, y1 - y0
    f = lambda x, y: f"{x - x0:.2f},{y1 - y:.2f}"
    out = []
    if standalone:
        out.append(f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W:.2f} {H:.2f}" width="{min(2400, W * 12):.0f}" style="background:#fff">')
    else:
        out.append(f'<svg class="ov" viewBox="0 0 {W:.2f} {H:.2f}" data-w="{W:.2f}" data-h="{H:.2f}">')
    out.append('<defs><marker id="ah" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0L10,5L0,10z" fill="#1d4ed8"/></marker>'
               '<marker id="ahc" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="5" markerHeight="5" orient="auto"><path d="M0,0L10,5L0,10z" fill="#ea580c"/></marker></defs>')
    # original drawing
    out.append('<g class="L-drawing" fill="none" stroke="#9ca3af" stroke-width="0.06">')
    for p in drw.paths:
        pts = " ".join(f(x, y) for x, y in p.pts)
        tag = "polygon" if p.closed else "polyline"
        out.append(f'<{tag} points="{pts}"/>')
    out.append('</g>')
    # bays by zone
    zones = sorted({b.zone for b in bays if b.floor == fl and b.zone})
    zc = {z: PALETTE[i % len(PALETTE)] for i, z in enumerate(zones)}
    out.append('<g class="L-bays">')
    for b in bays:
        if b.floor != fl:
            continue
        col = zc.get(b.zone, "#ef4444")
        pts = " ".join(f(x, y) for x, y in b.quad)
        st = TYPE_COL.get(b.type, "#64748b")
        sw = 0.18 if b.type != "Standard" else 0.05
        tip = html.escape(f"{b.pid} · {b.zone or 'no zone'} · {b.aisle_id or '-'} · {b.type}" + (f" · {'; '.join(b.flags)}" if b.flags else ""))
        out.append(f'<polygon points="{pts}" fill="{col}" fill-opacity="{0.28 if b.zone else 0.6}" stroke="{st}" stroke-width="{sw}"><title>{tip}</title></polygon>')
    out.append('</g>')
    out.append('<g class="L-ids" font-family="Arial" text-anchor="middle" fill="#111827">')
    for b in bays:
        if b.floor != fl:
            continue
        cx, cy = b.center
        fs = max(0.35, min(0.55, b.width * 0.2))
        n = b.normal("front")
        ang = math.degrees(math.atan2(-n[1], n[0]))
        if ang > 90: ang -= 180
        if ang < -90: ang += 180
        out.append(f'<text x="{cx - x0:.2f}" y="{y1 - cy:.2f}" font-size="{fs:.2f}" dominant-baseline="middle" transform="rotate({ang:.0f} {cx - x0:.2f} {y1 - cy:.2f})">{b.pid}</text>')
    for e in net.edges:
        if e.floor == fl and e.aisle_id:
            p = e.geom.interpolate(0.5, normalized=True)
            out.append(f'<text x="{p.x - x0:.2f}" y="{y1 - p.y + 0.4:.2f}" font-size="1.1" font-weight="700" fill="#1e3a8a" stroke="#fff" stroke-width="0.25" paint-order="stroke">{e.aisle_id} · {e.zone_id}</text>')
    out.append('</g>')
    # links and connectors
    out.append('<g class="L-links" fill="none" stroke="#1d4ed8" stroke-width="0.22" marker-end="url(#ah)">')
    for l in net.links:
        if l.floor == fl:
            out.append(f'<polyline points="{" ".join(f(x, y) for x, y, _ in l.coords)}"><title>Link {l.no} · {html.escape(l.name)} · {l.lanes} lane(s) × {l.lane_width} m</title></polyline>')
    out.append('</g><g class="L-connectors" fill="none" stroke="#ea580c" stroke-width="0.16" marker-end="url(#ahc)">')
    for c in net.connectors:
        if c.floor == fl:
            out.append(f'<polyline points="{" ".join(f(x, y) for x, y, _ in c.coords)}"><title>Connector {c.no} · {html.escape(c.name)}</title></polyline>')
    out.append('</g><g class="L-conflicts">')
    for ca in net.conflicts:
        if ca.floor == fl:
            col = {"PASSIVE": "#9ca3af", "UNDETERMINED": "#c026d3"}.get(ca.status, "#dc2626")
            out.append(f'<circle cx="{ca.point[0] - x0:.2f}" cy="{y1 - ca.point[1]:.2f}" r="0.45" fill="{col}" fill-opacity="0.85"><title>Conflict area {ca.no} · {ca.kind} · {ca.status} · {html.escape(ca.reason)}</title></circle>')
    out.append('</g><g class="L-flags" fill="none" stroke-width="0.25">')
    for i, fd in enumerate(findings):
        if fd["floor"] == fl and fd["x"] is not None and fd["severity"] in ("error", "warning", "review"):
            out.append(f'<circle cx="{fd["x"] - x0:.2f}" cy="{y1 - fd["y"]:.2f}" r="1.6" stroke="{SEV_COL[fd["severity"]]}"><title>{html.escape(fd["message"])}</title></circle>')
    out.append('</g></svg>')
    return "\n".join(out)


def write_report(path, project, drawings, bays, net, aisles, findings, summ, files):
    sev = Counter(f["severity"] for f in findings)
    floors = [d.floor for d in drawings]
    svgs = {d.floor: overlay_svg(d, bays, net, findings, standalone=False) for d in drawings}
    tiles = [("Parking spaces", summ["parking_spaces"]), ("Aisles / zones", summ["aisles"]), ("Links", summ["links"]),
             ("Connectors", summ["connectors"]), ("Conflict areas", summ["conflict_areas"]), ("Floors", len(floors))]
    rows = []
    order = {"error": 0, "warning": 1, "review": 2, "info": 3}
    for fd in sorted(findings, key=lambda r: (order[r["severity"]], r["check"])):
        where = f'{fd["x"]:.1f}, {fd["y"]:.1f}' if fd["x"] is not None else ""
        rows.append(f'<tr class="s-{fd["severity"]}"><td><span class="sv">{fd["severity"]}</span></td><td>{html.escape(fd["check"])}</td>'
                    f'<td>{fd["floor"] or "All"}</td><td class="mono">{where}</td><td>{html.escape(fd["message"])}</td></tr>')
    floor_rows = "".join(f"<tr><td>{f}</td>" + "".join(f"<td>{summ['parking_by_type'] and sum(1 for b in bays if b.floor == f and b.type == t)}</td>" for t in ["Standard", "Accessible", "EV", "VIP", "Reserved"]) + f"<td><b>{summ['parking_by_floor'][f]}</b></td></tr>" for f in floors)
    tabs = "".join(f'<button data-f="{f}"{" class=on" if i == 0 else ""}>{f}</button>' for i, f in enumerate(floors))
    panes = "".join(f'<div class="pane" data-f="{f}"{"" if i == 0 else " hidden"}>{svgs[f]}</div>' for i, f in enumerate(floors))
    filelist = "".join(f'<li><a href="{html.escape(n)}">{html.escape(n)}</a> <span>{html.escape(d)}</span></li>' for n, d in files)
    doc = f"""<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(project)} · SmartCAD report</title>
<style>
:root{{--bg:#f6f7f9;--card:#fff;--ink:#111827;--mute:#6b7280;--line:#e5e7eb}}
*{{box-sizing:border-box}}body{{margin:0;font:14px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:var(--bg);color:var(--ink)}}
header{{padding:20px 24px;background:#111827;color:#fff}}header h1{{margin:0;font-size:20px}}header p{{margin:4px 0 0;color:#9ca3af}}
main{{max-width:1400px;margin:0 auto;padding:20px 16px}}
.tiles{{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px}}
.tile{{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px}}.tile b{{display:block;font-size:26px}}.tile span{{color:var(--mute)}}
.sevs{{display:flex;gap:8px;flex-wrap:wrap;margin:14px 0}}.sevs span{{padding:4px 10px;border-radius:99px;font-weight:600;color:#fff}}
section{{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px;margin-top:16px}}h2{{margin:0 0 10px;font-size:16px}}
.tabs button{{border:1px solid var(--line);background:#fff;padding:6px 14px;border-radius:8px;cursor:pointer;margin-right:6px}}.tabs button.on{{background:#111827;color:#fff}}
.lay{{display:flex;gap:12px;flex-wrap:wrap;margin:10px 0;color:var(--mute)}}
.pane{{border:1px solid var(--line);border-radius:8px;overflow:hidden;height:70vh;background:#fff;cursor:grab;touch-action:none}}.pane svg{{width:100%;height:100%;display:block}}
table{{width:100%;border-collapse:collapse;font-size:13px}}td,th{{text-align:left;padding:6px 8px;border-bottom:1px solid var(--line);vertical-align:top}}
.sv{{font-weight:700;text-transform:uppercase;font-size:11px}}.s-error .sv{{color:#dc2626}}.s-warning .sv{{color:#d97706}}.s-review .sv{{color:#c026d3}}.s-info .sv{{color:#2563eb}}
.mono{{font-family:ui-monospace,Menlo,monospace;white-space:nowrap}}.filter{{margin-bottom:8px}}
ul.files li{{margin:4px 0}}ul.files span{{color:var(--mute)}}.key i{{display:inline-block;width:12px;height:12px;border-radius:3px;margin:0 4px -2px 0}}
</style></head><body>
<header><h1>{html.escape(project)}</h1><p>SmartCAD drawing-to-Vissim report · {len(floors)} floor(s): {", ".join(floors)}</p></header>
<main>
<div class="tiles">{"".join(f'<div class="tile"><b>{v:,}</b><span>{k}</span></div>' for k, v in tiles)}</div>
<div class="sevs"><span style="background:#dc2626">{sev.get('error',0)} errors</span><span style="background:#d97706">{sev.get('warning',0)} warnings</span><span style="background:#c026d3">{sev.get('review',0)} to review</span><span style="background:#2563eb">{sev.get('info',0)} notes</span></div>
<section><h2>Drawing overlay</h2>
<div class="tabs">{tabs}</div>
<div class="lay">{"".join(f'<label><input type="checkbox" data-l="{k}" checked> {v}</label>' for k, v in [("drawing","Original drawing"),("bays","Bays by zone"),("ids","Parking IDs"),("links","Links"),("connectors","Connectors"),("conflicts","Conflict areas"),("flags","Flags")])}</div>
<p class="key"><i style="background:#1d4ed8"></i>Link <i style="background:#ea580c"></i>Connector <i style="background:#dc2626"></i>Conflict area with priority <i style="background:#9ca3af"></i>Passive <i style="background:#c026d3"></i>Needs a decision · Bay outline: <i style="background:#2563eb"></i>Accessible <i style="background:#16a34a"></i>EV <i style="background:#a16207"></i>VIP <i style="background:#9333ea"></i>Reserved · Scroll to zoom, drag to pan, hover for details.</p>
{panes}
</section>
<section><h2>Parking supply</h2><table><tr><th>Floor</th><th>Standard</th><th>Accessible</th><th>EV</th><th>VIP</th><th>Reserved</th><th>Total</th></tr>{floor_rows}
<tr><td><b>All floors</b></td>{"".join(f"<td><b>{summ['parking_by_type'].get(t,0)}</b></td>" for t in ["Standard","Accessible","EV","VIP","Reserved"])}<td><b>{summ['parking_spaces']}</b></td></tr></table></section>
<section><h2>Validation</h2><div class="filter"><select id="sevf"><option value="">All findings</option><option>error</option><option>warning</option><option>review</option><option>info</option></select></div>
<table id="vt"><tr><th>Severity</th><th>Check</th><th>Floor</th><th>X, Y</th><th>Finding</th></tr>{"".join(rows)}</table></section>
<section><h2>Files</h2><ul class="files">{filelist}</ul></section>
</main>
<script>
document.querySelectorAll('.tabs button').forEach(b=>b.onclick=()=>{{document.querySelectorAll('.tabs button').forEach(x=>x.classList.toggle('on',x===b));document.querySelectorAll('.pane').forEach(p=>p.hidden=p.dataset.f!==b.dataset.f)}});
document.querySelectorAll('.lay input').forEach(c=>c.onchange=()=>document.querySelectorAll('.L-'+c.dataset.l).forEach(g=>g.style.display=c.checked?'':'none'));
document.getElementById('sevf').onchange=e=>document.querySelectorAll('#vt tr[class]').forEach(r=>r.hidden=e.target.value&&!r.classList.contains('s-'+e.target.value));
document.querySelectorAll('.pane svg').forEach(svg=>{{let W=+svg.dataset.w,H=+svg.dataset.h,v=[0,0,W,H],drag=null;
const set=()=>svg.setAttribute('viewBox',v.join(' '));
svg.addEventListener('wheel',e=>{{e.preventDefault();const r=svg.getBoundingClientRect(),k=e.deltaY>0?1.2:1/1.2,s=Math.max(v[2]/r.width,v[3]/r.height);
const ox=(r.width*s-v[2])/2,oy=(r.height*s-v[3])/2,mx=v[0]-ox+(e.clientX-r.left)*s,my=v[1]-oy+(e.clientY-r.top)*s;v=[mx-(mx-v[0])*k,my-(my-v[1])*k,v[2]*k,v[3]*k];set()}},{{passive:false}});
svg.addEventListener('pointerdown',e=>{{drag=[e.clientX,e.clientY];svg.setPointerCapture(e.pointerId)}});
svg.addEventListener('pointermove',e=>{{if(!drag)return;const r=svg.getBoundingClientRect(),s=Math.max(v[2]/r.width,v[3]/r.height);v[0]-=(e.clientX-drag[0])*s;v[1]-=(e.clientY-drag[1])*s;drag=[e.clientX,e.clientY];set()}});
svg.addEventListener('pointerup',()=>drag=null)}});
</script></body></html>"""
    with open(path, "w", encoding="utf-8") as f:
        f.write(doc)
