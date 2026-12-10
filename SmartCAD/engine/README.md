# SmartCAD engine

Parking layout drawings (DWG, DXF or vector PDF) in; a PTV Vissim network and a parking inventory out.

```
python -m smartcad B1.dxf B2.dxf B3.dxf -o out/ --project "Mall car park"
```

Floors are stacked in the order given, first file = top floor. Name floors with `file@NAME`
(`Level-1.dxf@L1`), or give one name per page for a multi-page PDF (`layout.pdf@B1,B2`).

## What it produces

| File | What it is |
|---|---|
| `model.inpx` | Vissim network: links, connectors, conflict areas with priorities, one parking lot per bay, one level per floor |
| `build_vissim.py` + `network.json` | Builds the same network inside Vissim through COM and saves `model_com.inpx` (run on the Vissim PC) |
| `parking_inventory.xlsx` | Zone ID, Aisle ID, Parking ID, Type, Floor, Status per bay, plus totals per aisle, zone, floor and type (live COUNTIFS formulas) |
| `overlay_<floor>.svg` | The original drawing with bays coloured by zone, parking IDs, links, connectors, conflict areas and flags |
| `report.html` | Summary, zoomable overlay with layer toggles, parking supply table and every validation finding |
| `validation.csv`, `summary.json` | The same findings and totals as data |

IDs match across files: Vissim parking lot number = numeric part of the Parking ID (`P0042` → lot 42),
lot zone = zone number (`Z007` → 7), and each lot's name starts with its Parking ID, zone and aisle.

## How it reads a drawing

1. **Units and scale.** DXF `$INSUNITS`; if missing, the scale that turns most lines into 2.2–4.3 m × 4.3–6.6 m stalls.
   PDFs: tries common paper scales (1:50 to 1:1000) the same way, or pass `--pdf-scale` (metres per point).
   Original coordinates are kept, so the model lines up with the CAD file.
2. **Bays** from three sources, de-duplicated by centre: bay-sized blocks, closed rectangles / 3-sided outlines,
   and pairs of parallel stall lines (also angled bays, double stripes, and one line drawn through a back-to-back pair).
3. **Bay type** from text or symbols inside the bay (EV, wheelchair, VIP, RESERVED…), block or layer names,
   or width (wider than 3.3 m with no symbol → Accessible, flagged for review). Patterns are in `config.py`.
4. **Aisle side.** Rays from both short ends of each bay: the end that opens onto a centreline, or a facing row
   across a normal aisle, is the front. Half the gap to the facing row is the aisle half-width.
5. **Roads.** Centrelines from layers like `C-ROAD-CL` / `RAMP-CL`, plus aisle centrelines derived from bay rows.
   Gaps up to 6 m are closed, everything is noded into a graph, and chains are merged between junctions.
   With no centreline layer (most PDFs), the ends of parallel aisles are joined into cross aisles and flagged.
6. **Widths** measured by rays to kerbs, walls and bay fronts; **direction** from arrow blocks or triangles;
   **entries/exits** from ENTRY / EXIT / IN / OUT text near open road ends.
7. **Floors.** Open ramp ends on different floors within 8 m are joined; ramp links climb with z offsets.
8. **Vissim objects.** Two-way roads become two offset links (right- or left-hand traffic, `--drive`).
   Links are trimmed back at junctions and joined by curved connectors for every allowed movement
   (U-turns only at dead ends). One-way aisles with bays on both sides get two lanes, one per side.
   Conflict areas come from overlapping link/connector footprints: diverges are passive, higher road
   class keeps priority, turning yields to through, and equal classes give way to the right (or left).
   Parallel equal-class conflicts are left undetermined and listed for the engineer.

## Checks before hand-over

Disconnected links, missing connectors, duplicate connectors, overlapping links, lane widths outside 2.5–4.5 m,
links unreachable from an entry or with no route to an exit, undetermined or misplaced conflict areas,
counts compared with "PARKING PROVIDED: N CARS" style notes in the drawing, duplicated bay numbers,
bays with no aisle, and every guess the reader made (scale, aisle side, type from width, default widths).

## Layer names

Defaults recognise common names (centreline: `CENT`, `CL`, `AXIS`, `DRIVE LINE`; ramp: `RAMP`; kerbs and walls:
`KERB`, `CURB`, `EDGE`, `WALL`, `COLUMN`; arrows: `ARROW`, `DIR`, `FLOW`; ignored: `DIM`, `GRID`, `TITLE`…).
For a client's own CAD standard, pass a JSON file:

```json
{ "layer_roles": { "centerline": "^TRF-CL" }, "drive_side": "left", "floor_height": 3.2 }
```

## Limits (be honest with clients)

- Scanned PDFs have no linework; they need a vector PDF or DWG.
- DWG needs the free ODA File Converter installed (ezdxf uses it), or save as DXF.
- The `.inpx` is written to the Vissim 2024 schema but has not been opened in Vissim on this machine;
  `build_vissim.py` uses the documented COM calls (`AddLink`, `AddConnector`, `AddParkingLot`) and logs
  anything Vissim refuses to `build_vissim_problems.txt`. Verify the first project of each client in Vissim.
- Conflict-area priorities follow the rules above; an engineer should review them, especially "UNDETERMINED".

## Setup

```
python3 -m venv .venv && .venv/bin/pip install -r requirements.txt
.venv/bin/python samples/make_sample.py          # writes samples/basement/B1-B3.dxf
.venv/bin/python -m smartcad samples/basement/B1.dxf samples/basement/B2.dxf samples/basement/B3.dxf -o ../sample
.venv/bin/python samples/make_sample.py /tmp/big --big 8   # ~3,200-bay stress test
```

## Browser app (`../app/`)

The self-serve app at `/SmartCAD/app/` runs this same package in the visitor's browser with Pyodide
(`app/worker.js` fetches `engine/smartcad/*.py`), so drawings are never uploaded. PDFs are turned into
linework by pdf.js in the page and passed to the engine as `.pdfjson`. DWG is not readable in a browser.

- Free pilot: one level up to 500 bays, once per browser. Larger runs preview free and unlock on payment.
- Payment: set `razorpayKey` in `assets/js/config.js` for Razorpay Checkout. While it is empty, buyers email
  hello@inraasolution.com to pay and you send an unlock code from `app/code.html` (paste their Run ID).
- The lock lives in the browser (no backend on GitHub Pages); it is not server-verified.
- After changing engine files, bump `worker.js?v=` in `app/app.js` so browsers fetch the new code.
