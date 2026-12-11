# Labelling protocol: Sindh 2022 flood chips

One page. Read it before every session; consistency matters more than speed.

## What a chip is

- 512 × 512 px at 10 m (5.12 × 5.12 km), on the UTM 42N grid (EPSG:32642), cell edges on multiples of 5,120 m.
- Sentinel-1 radar (VV, VH) from one date, plus Sentinel-2 optical **from the same day or one day apart**.
- Four Sentinel-1 / Sentinel-2 pairs: 30/31 Aug, 8/8 Sep, 23/23 Sep, 5/5 Oct 2022.
- 93 chips in five strata (from the Stage 2 comparison map): open flood, Indus riverbed, foothills, mixed crops, dry.

## Classes

| Value | Class | Paint with |
|---|---|---|
| 1 | **Water**: open water or water clearly visible between plants, in the Sentinel-2 image | Water (W) |
| 0 | **Not water**: everything else you can see clearly (dry or wet soil, crops without visible water, villages, roads, sand) | Not water (E) |
| −1 | **Unsure / no data**: cloud, cloud shadow, haze, image edge, or anything you cannot decide | Unsure (U) |

## Rules

1. **Label what Sentinel-2 shows**, not what the radar suggests. Use the radar views only to find edges and to check.
2. **When unsure, mark unsure (−1).** Never guess. Unsure pixels are ignored in scoring.
3. **Wet soil is not water.** In false colour (view 2), water is black or very dark blue; wet soil is dark brown but not black.
4. **Water among crops counts only if you can see the water.** If crops hide it completely, label not water and note "possible
   water under crops" in the notes field.
5. **Rivers, canals and lakes are water** (like Sen1Floods11, labels include permanent water).
6. **Thin features:** canals and channels at least ~2 pixels (20 m) wide are water; narrower ones are not water.
7. **Cloud and shadow are unsure.** The tool pre-marks them from Sentinel-2's own cloud mask (SCL); extend by hand where the
   mask misses haze or shadow edges.
8. **Edges:** follow the visible waterline in true colour (view 1) at a zoom of at least 2×.
9. **Start from the pre-label, never trust it.** The MNDWI pre-label is a first guess: it misses muddy water and
   adds false water on dark shadows and wet roofs.
10. **Mark done only after checking the whole chip at 2× zoom.** Typical time: 10–20 minutes.

## Self-agreement check

After labelling everything, turn on **Repeat check** in the tool and relabel **10 chips** (2 per stratum) **at least a week
later**, without looking at the first labels. `tools/labels_to_dataset.py` reports the water IoU between the two passes.
Aim for ≥ 0.85; below 0.75, re-read these rules and look at where the passes disagree before trusting the dataset.

## Workflow

1. In Google Drive, folder `flood_labelling`: download the four `sindh_label_scene_*.tif` files and `sindh_label_chips_index.csv`.
2. Open the labeller (https://claude.ai/artifact/UMrfdFQoAzMwfRfp8B1a6v) and drop all five files on it.
3. Label chip by chip. Work saves automatically to the page; **Export labels** downloads everything as JSON.
4. Build the dataset: `python tools/labels_to_dataset.py labels.json <folder with scenes> dataset/`.
