# Stage 2 — U-Net flood detector (Sen1Floods11)

**Run:** 10 Dec 2026
**Notebook:** `notebooks/stage2_unet_sen1floods11.ipynb` (Google Colab, T4 GPU)
**Sindh input:** `gee/export_sindh_for_unet.js` → Drive `flood_stage2/sindh_unet_input_2022.tif` (216 MB)
**Outputs in Drive `flood_stage2/`:** model `unet_resnet34_sen1floods11.pt`, `stage2_scores.csv`,
`stage2_scores_per_event.csv`, `sindh_unet_vs_threshold_2022.tif`, `sindh_unet_water_prob_2022.tif`,
`stage2_sindh_summary.csv`

---

## 1. Data

- **Sen1Floods11, hand-labelled part:** 446 chips, 512 × 512 px, 10 m, 11 flood events on 6 continents (2016–2019).
  - Split: train 252 / valid 89 / test 90, plus **Bolivia** (15 chips, a whole event held out).
  - Input: Sentinel-1 **VV + VH** in dB. Labels: 1 water, 0 not water, −1 no data (drawn by experts, partly from Sentinel-2).
  - Labels mark **all** water (permanent + flood), not just new flood water.
- A further ~4,385 chips have automatic ("weak") labels. Not used yet.

## 2. Method

| Setting | Value |
|---|---|
| Model | U-Net, ResNet-34 encoder, ImageNet weights, 2 input bands |
| Normalisation | clip to train 0.5–99.5 percentile, then standardise per band |
| Augmentation | random 256 × 256 crops, flips, 90° rotations (4 crops per chip per epoch) |
| Loss | weighted cross-entropy (water × 3) + Dice, no-data ignored |
| Optimiser | AdamW, lr 3e-4, one-cycle schedule, 60 epochs, batch 16 |
| Model selection | best validation IoU → **epoch 13** |
| Baselines | VV < −16 dB (single image); Otsu threshold on VH per chip |

## 3. Results on labelled data

| Split | Method | IoU | Precision | Recall | F1 |
|---|---|---|---|---|---|
| test | **U-Net** | **0.654** | 0.836 | 0.750 | 0.791 |
| test | VV < −16 dB | 0.454 | 0.710 | 0.558 | 0.625 |
| test | Otsu (VH) | 0.230 | 0.253 | 0.714 | 0.374 |
| bolivia | **U-Net** | **0.604** | 0.857 | 0.672 | 0.753 |
| bolivia | VV < −16 dB | 0.505 | 0.864 | 0.548 | 0.671 |
| bolivia | Otsu (VH) | 0.403 | 0.432 | 0.857 | 0.575 |

- The U-Net beats both baselines on the test set (+0.20 IoU over VV < −16 dB) and on the unseen Bolivia event (+0.10).
- Its errors are mostly **missed water** (recall 0.67–0.75), not false alarms (precision ~0.85).
- Best epoch was 13 of 60: with only 252 training chips the model stops improving early.

### Per event (test set; few chips each, so rough)

| Event | Chips | Water % | U-Net | VV < −16 | Otsu |
|---|---|---|---|---|---|
| Ghana | 11 | 8.0 | 0.523 | 0.416 | 0.109 |
| India | 14 | 21.3 | 0.668 | 0.658 | 0.386 |
| Mekong | 6 | 14.5 | 0.838 | 0.760 | 0.311 |
| Nigeria | 4 | 16.2 | 0.879 | 0.710 | 0.299 |
| **Pakistan** | 6 | 18.0 | **0.164** | **0.132** | **0.206** |
| Paraguay | 14 | 7.3 | 0.534 | 0.383 | 0.167 |
| Somalia | 6 | 6.5 | 0.474 | 0.180 | 0.161 |
| Spain | 6 | 23.8 | 0.720 | 0.634 | 0.413 |
| Sri Lanka | 9 | 18.5 | 0.869 | 0.220 | 0.226 |
| USA | 14 | 3.1 | 0.552 | 0.269 | 0.078 |

The U-Net beats the VV rule in every event.

### Why Pakistan scores so low (looked at all 6 chips)

- **Pakistan_849790** dominates the score: the label marks most of the chip as water, but the radar shows mostly bright,
  textured land. Every method misses it. Most likely shallow water among crops/vegetation (plants scatter the radar back)
  or a change between the Sentinel-2 date used for labelling and the radar date. **Some flood water is invisible to radar.**
- **664885:** a clear lake that both methods find, but the label leaves it out (looks like no-data / cloud), so it isn't scored.
- **694942:** U-Net matches the water closely; VV rule adds speckle false alarms. Clear U-Net win.
- **70625:** dark rectangular fields (bare / wet / paddy fields?) → VV rule calls them water, U-Net mostly doesn't.
  Same question as the "scattered blobs in the east" in Stage 1.
- **528249:** dark patch called water by both, label says no water: dark dry ground (sand, smooth soil) or unlabelled water.
- **167553:** hilly terrain: shadows give false water streaks, much more for the VV rule. (Why Stage 1 masks slopes.)

**Lesson:** the U-Net resists look-alikes (dark fields, shadows, speckle) better than a fixed threshold, but no radar method
sees water hidden among vegetation, and dark dry ground is the main false-alarm risk for single-image methods.

## 4. Sindh 2022 comparison

Window 30 Aug – 11 Sep 2022, comparison box 67.5–68.0°E, 26.35–27.2°N (~4,700 km²), 10 m, both maps with
permanent water, slopes > 5° and specks < 8 px removed.

| | km² | Mean VV (dB) | Mean VH (dB) |
|---|---|---|---|
| Threshold method (Stage 1 rules, same dates) | 1,896.19 | | |
| U-Net, new water | 2,684.22 | | |
| U-Net, all water incl. permanent | 2,909.66 | | |
| **Both agree flooded** | **1,890.46** | −22.04 | −28.00 |
| U-Net only | 793.76 | −14.26 | −23.29 |
| Threshold only | 5.73 | −18.34 | −25.87 |
| Neither (dry) | 1,881.01 | −9.00 | −16.78 |
| **Agreement IoU** | **0.70** | | |

- The U-Net finds **99.7%** of the threshold flood; 70.4% of the U-Net flood is also in the threshold map.
- The two methods agree on a core flood of ~1,890 km². The U-Net adds ~794 km² (+42%).
- "U-Net only" pixels average **−14 dB VV**, much brighter than the agreed water (−22 dB), so they are mostly
  **not open water**: a mix of possible real water (shallow/vegetated, flood margins) and possible false alarms.

### Where the "U-Net only" (orange) areas are

- **Inside the Indus riverbed**, next to the permanent channel: the river widened in flood. Likely **real water** that
  the threshold missed because sandy riverbed was already dark in May–June (no 3 dB drop): a blind spot of change detection.
- **Fringes around the flood edges** in the centre: shallow margins, partly real, partly borderline.
- **Large patches on the western edge** (Kirthar foothills): **most likely false alarms** (dark dry ground / sand),
  or possibly hill-torrent flooding. To check.
- **Straight edges** in the flooded area east of centre: almost certainly a **seam between two Sentinel-1 passes on
  different dates** (water levels differed). Not a method error, but it affects the map. Check the acquisition dates
  printed in the Earth Engine console.

Agreement is not accuracy: the check is `gee/check_sentinel2_sept2022.js` + UNOSAT / Copernicus EMS maps.

### Sentinel-2 visual check (10 Dec, `gee/check_sentinel2_sept2022.js`)

False-colour (SWIR/NIR/red) median of clear pixels, 30 Aug – 30 Sep 2022, with the "U-Net only" layer on top
(comparison map uploaded as asset `projects/sage-sunrise-517221-d4/assets/sindh_unet_vs_threshold_2022`).

- **Western edge (Kirthar foothills): false alarms.** The large orange patches sit on pale pink/cream bare dry land.
  Smooth dry ground looks dark to radar; the single-image U-Net can't tell it from water. Change detection avoids this.
- **Indus riverbed: real water.** Orange covers grey-blue, sediment-laden flood water across the whole riverbed.
  Change detection missed it because the sandy riverbed was already dark before the flood (no 3 dB drop).
- **Inside the main flood (left-centre): mostly real water**; some orange lines follow roads/embankments (edge effects?).
- **Centre crop areas: mixed.** Orange on dark ponds = water; orange on bright green crops = false alarm or water under crops.
- The straight edges seen in the radar map do **not** appear in Sentinel-2 → confirmed as a seam between radar passes.

**Summary:** each method fails where its assumption breaks: change detection on surfaces that were already dark
(riverbeds); the single-image U-Net on dry surfaces that look dark (bare foothills). Strong case for a model that gets
both the before and after images.

### Sentinel-2 check in numbers (`gee/measure_sentinel2_agreement.js`)

% of clear-view area that Sentinel-2 classes as water (MNDWI > 0), vegetation (NDVI > 0.4) or bare.

| Category | km² | km² clear view | % water | % vegetation | % bare |
|---|---|---|---|---|---|
| Both flooded (sanity check) | | | | | |
| Dry (sanity check) | | | | | |
| Threshold only | | | | | |
| U-Net only, whole box | | | | | |
| U-Net only, west edge | | | | | |
| U-Net only, Indus riverbed | | | | | |
| U-Net only, centre | | | | | |

Caveats: September blend (water receding), muddy water can fall below MNDWI 0, water under crops invisible to both
satellites, zones are rough rectangles.

## 5. Verdict (so far)

On labelled data the U-Net clearly beats single-image thresholds, including on an unseen flood. On Sindh it reproduces
the Stage 1 core flood almost exactly and adds up to ~42% more, part plausibly real (Indus riverbed, margins), part
plausibly false (western edge). Which method is closer to the truth is **not yet known** and depends on the
Sentinel-2 / UNOSAT check.

The U-Net needs **no before image**, so it could map a flood from the first radar pass after a disaster.
A promising next model: give it the before image too (combine both methods' strengths).

## 6. Limitations

- Small training set (252 chips); few from South Asia; Pakistan test score rests on 6 chips, one dominating.
- Single-image model: relies on the JRC mask to separate new flood water from permanent water; can confuse dark dry ground with water.
- Water hidden among crops/vegetation is invisible to all radar methods here → likely **under-count** in all maps.
- The Sindh "after" image is a patchwork of passes on different dates (visible seam).
- Sindh has no labels yet: Part 6 measures agreement, not accuracy.
- One training run, one seed.

## 7. To do

- [x] Run `gee/check_sentinel2_sept2022.js`; upload comparison map as an asset; check orange areas by eye.
- [ ] Run `gee/measure_sentinel2_agreement.js` and fill in the numbers table.
- [ ] Record the Sentinel-1 acquisition dates (console of the export script) and locate the seam.
- [ ] Accuracy check vs UNOSAT / Copernicus EMS for both maps (Stage 1 to-do, now covers Stage 2 too).
- [ ] Retrain with 2–3 seeds to see how much scores vary.

## 8. Ideas for later

- Add the ~4,385 weakly-labelled chips.
- Feed the before image as extra input bands (change detection + deep learning).
- Hand-label a few Sindh chips against Sentinel-2; use them to test (and later fine-tune) the model.
