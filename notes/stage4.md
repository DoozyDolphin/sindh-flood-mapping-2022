# Stage 4 (first pass) — people and built-up area in the 2022 flood water

Run: 11 Dec 2026, `gee/stage4_exposure_2022.js` → `data/exposure_by_window_2022.csv`, `data/exposure_by_duration_2022.csv`.
Figure: `docs/scripts/make_exposure_figure.py`.

## Method

- Flood mask: the Stage 1 change-detection rule, rebuilt for each of the 15 twelve-day windows (1 Jul – 27 Dec 2022).
- Population: WorldPop 2020, 100 m, Pakistan (`WorldPop/GP/100m/pop`). Built-up: GHSL GHS-BUILT-S 2020.
- Each 100 m population cell gets the **share** of its area under flood water (mean of the 10 m mask via
  `reduceResolution`), and people / built-up area are weighted by that share. Summed per district (FAO GAUL 2015
  level 2, clipped to the Stage 1 study box).
- Duration: a cell counts as flooded in a window if at least half of it is under water. People are then counted by
  how many windows their cell was flooded in (≥ 1, 3, 5, 8).

## Results

![People living in flood water](../docs/figures/exposure_2022.png)

- **Peak:** about **1.20 million people** lived in flooded cells in the window starting 11 Sep (1.19 M in the
  30 Aug window).
- **Duration:** 1.62 M people were in a flooded cell in at least one window; 0.95 M for ≥ 3 windows (~5 weeks);
  0.68 M for ≥ 5 (~2 months); **0.43 M for ≥ 8 windows (~3 months)**, of whom 0.27 M in Dadu.
- **By district** (≥ 8 windows): Dadu 265 k, Naushahro Feroze 58 k, Larkana 55 k, Nawabshah 40 k, Khairpur 10 k.
- Built-up area under water peaks at ~10 km² (11 Sep window). This is small compared with 3,900 km² of water; see
  caveats.

## Check against Stage 1

Flooded area summed over districts, compared with Stage 1's exact area per window:

| | Stage 4 vs Stage 1 |
|---|---|
| From the peak (30 Aug) onward | **2–4% higher** in every window |
| July – mid August (small areas) | 6–11% higher |
| Any window lower | none |

The two agree closely but **not perfectly, and always in the same direction**. Two differences in how they were
measured could explain it; neither is confirmed yet:

1. **Stage 1's area CSV was measured at 30 m, not 10 m** (`gee/export_flood_timeseries.js` used `scale: 30` with
   `bestEffort: true`, which may coarsen further). At 30 m the 8-pixel minimum mapping unit removes patches up to
   7,200 m² instead of 800 m², so Stage 1 drops more small flood patches. This fits the pattern: Stage 1 is always
   lower, and the gap is largest (6–11%) in July–August, when the flood was mostly small patches. **Most likely cause.**
2. Stage 4 ran the smoothing and the minimum-patch step on WorldPop's latitude/longitude grid (~9 × 10 m pixels at
   26°N) instead of Sentinel-1's UTM grid.

**Both scripts are now fixed but not yet rerun** (the Earth Engine project hit its monthly noncommercial quota on
11 Dec): Stage 1 area is measured at 10 m in UTM, and Stage 4 pins its composites to the UTM 10 m grid. If (1) is the
cause, the rerun will raise **Stage 1's** areas, including the 3,863 km² peak, rather than lower Stage 4's people
counts. Until then, treat both as ±5%. (An earlier commit message said "within 2–3%": that was wrong for the early
windows; `tests/test_results.py` pins the real figures.)

## Caveats

- WorldPop 2020 is a **model** of where people live, not a census, and not who was there in August 2022.
- "In a flooded cell" is **not** "displaced", "affected" or "homeless". People moved to embankments and camps.
- Sentinel-1 misses water under buildings and dense trees, so **flooded villages are likely undercounted**: the radar
  sees open water beside houses, not under them. The same applies to GHSL built-up area, and partly explains why the
  built-up number is small.
- District names are GAUL 2015 (e.g. "Nawabshah" is now Shaheed Benazirabad); districts are clipped to the study box,
  so totals are for the box, not whole districts (Hyderabad, Sanghar and Lasbela are only slivers).

## Next

- Rerun both fixed scripts and update the numbers (tests will flag every quoted number that moves).
- Compare with official numbers where they exist (NDMA / PDMA Sindh district figures, the 2022 PDNA), as a sanity
  check rather than ground truth.
- Add health facilities and schools in flooded cells (Stage 5 responder map).
