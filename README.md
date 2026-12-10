# Sentinel-1 flood mapping of the 2022 Sindh floods

**Change detection vs. a single-image U-Net, evaluated against UNOSAT and Sentinel-2.**
Dadu district, Sindh, Pakistan · July–December 2022

![Sentinel-1](https://img.shields.io/badge/Sentinel--1-GRD%20IW%2010%20m-2f6db5)
![Google Earth Engine](https://img.shields.io/badge/Google%20Earth%20Engine-JavaScript-4285F4)
![PyTorch](https://img.shields.io/badge/PyTorch-U--Net%20ResNet--34-EE4C2C)
![Dataset](https://img.shields.io/badge/training-Sen1Floods11-555555)
![License](https://img.shields.io/badge/code-MIT-lightgrey)

Against UNOSAT's expert flood map of 31 August 2022, a U-Net working from a single post-event radar image
recovers **94%** of the mapped flood (IoU 0.82). Classic pre/post change detection recovers **75%** (IoU 0.72)
but is more precise. The two methods fail in different, physically explainable places. Both miss
inundated vegetation.

<p align="center"><img src="docs/figures/flood_extent_2022.gif" width="560" alt="Flood extent every 12 days, July to December 2022"></p>

<p align="center"><img src="docs/figures/scores_vs_unosat.png" width="720" alt="Scores of both flood maps against UNOSAT"></p>

## Contents

- [Key findings](#key-findings)
- [Study area and data](#study-area-and-data)
- [Methods](#methods)
- [Results](#results)
- [Reproduce](#reproduce)
- [Repository layout](#repository-layout)
- [Limitations](#limitations)
- [Data and credits](#data-and-credits)

## Key findings

1. **The U-Net beats single-image thresholds on labelled data**, including a flood event it never saw.
   Water IoU is 0.654 against 0.454 (VV < −16 dB) on the Sen1Floods11 test split, and 0.604 against 0.505 on the held-out Bolivia event.
2. **On Sindh, the U-Net is the more complete map and change detection the more precise one.**
   - U-Net: IoU 0.816, precision 0.862, recall 0.938.
   - Change detection: IoU 0.721, precision 0.946, recall 0.752.
3. **The disagreement is systematic.** Checked against Sentinel-2, U-Net-only pixels in the Indus riverbed are
   65% water. Dry-season sand is already dark, so change detection sees no change there. On the
   Kirthar foothills, U-Net-only pixels are 96% bare soil: dry, smooth ground looks like water in one image.
4. **Radar under-counts flooded vegetation.** UNOSAT maps 11% of the area both methods call dry as flood, and
   every method scores ≤ 0.21 IoU on the Sen1Floods11 Pakistan chips.
5. **The flood persisted.** Flooded area peaked at 3,863 km² (30 Aug – 10 Sep window). On 16 – 27 Dec, 967 km² was
   still under water in the 18,500 km² study area: a quarter of the peak, more than three months later.

## Study area and data

| | |
|---|---|
| Study area | 67.2–68.4°E, 26.0–27.4°N (~18,500 km²): Dadu district, Manchar Lake |
| Comparison box | 67.5–68.0°E, 26.35–27.2°N (~4,700 km²) |
| Radar | Sentinel-1 GRD, IW mode, descending passes, VV and VH, 10 m |
| Pre-event | 1 May – 15 Jun 2022 |
| Post-event (comparison) | 30 Aug – 11 Sep 2022, one 12-day repeat cycle |
| Training data | Sen1Floods11 hand-labelled split: 252 train / 89 validation / 90 test chips, plus 15 Bolivia chips |
| Reference | UNOSAT `S2_20220831_FloodExtent_Sindh` (FL20220808PAK), Sentinel-2, 31 Aug 2022 |
| Masks | JRC GSW permanent water (seasonality ≥ 10 months), HydroSHEDS slope ≥ 5° |

## Methods

**Change detection** (`gee/flood_2022_sindh.js`, `gee/flood_duration_2022.js`)

```
flooded = (σ⁰_post − σ⁰_pre < −3 dB) AND (σ⁰_post < −16 dB)      # VV, after a 50 m focal median
```

**U-Net** (`notebooks/stage2_unet_sen1floods11.ipynb`, Google Colab, T4 GPU)

| Setting | Value |
|---|---|
| Architecture | U-Net, ResNet-34 encoder, ImageNet initialisation, 2 input bands (VV, VH), 24.4 M parameters |
| Normalisation | Per-band clip to the training 0.5–99.5th percentile, then standardisation |
| Augmentation | Random 256 px crops, flips, 90° rotations |
| Loss | Weighted cross-entropy (water × 3) + Dice; no-data ignored |
| Optimiser | AdamW, lr 3 × 10⁻⁴, one-cycle schedule, 60 epochs, batch 16 |
| Model selection | Best validation IoU (epoch 13) |
| Inference | 512 px sliding window, 64 px overlap, centre-weighted blending, p > 0.5 |

**Common post-processing.** Permanent water and slopes ≥ 5° are removed; the minimum mapping unit is 8 connected pixels.

**Evaluation**
- **Labelled data:** IoU, precision, recall and F1 from pixel counts summed over each split.
- **UNOSAT:** polygons rasterised to 10 m (EPSG:32642). The comparison is restricted to UNOSAT's analysed extent (north of ~26.81°N), pixels cloud-free on 31 Aug (Sentinel-2 SCL), and areas outside the masks.
- **Sentinel-2:** MNDWI > 0 (water) and NDVI > 0.4 (vegetation) on a cloud-masked median, 30 Aug – 30 Sep 2022.

## Results

### Benchmark on labelled data

| Method | Test IoU | Test precision | Test recall | Bolivia IoU |
|---|---|---|---|---|
| **U-Net** | **0.654** | 0.836 | 0.750 | **0.604** |
| VV < −16 dB | 0.454 | 0.710 | 0.558 | 0.505 |
| Otsu on VH | 0.230 | 0.253 | 0.714 | 0.403 |

<p align="center"><img src="docs/figures/iou_per_event.png" width="720" alt="Water IoU per flood event"></p>

On the Pakistan chips, one chip dominates the score: most of its labelled water shows little or no low-backscatter signal.

<details>
<summary>Pakistan test chips (VV, VH, label, U-Net, VV &lt; −16 dB)</summary>

<img src="docs/figures/pakistan_test_chips.png" width="900" alt="Pakistan test chips">
</details>

### Sindh 2022: U-Net vs. change detection

| Category | Area (km²) | Mean VV (dB) | UNOSAT flood (%)¹ | Sentinel-2 water (%) |
|---|---|---|---|---|
| Both flooded | 1,890 | −22.0 | 95 | 88 |
| U-Net only | 794 | −14.3 | 64 | 48 |
| Change detection only | 6 | −18.3 | 70 | 65 |
| Dry by both | 1,881 | −9.0 | 11 | 15 |

¹ Within the 2,118 km² UNOSAT comparison area only.

<p align="center"><img src="docs/figures/unet_vs_change_detection_map.png" width="420" alt="U-Net vs change detection map"></p>

**Where the U-Net-only pixels are** (Sentinel-2 false colour, right: U-Net only in orange):

| Zone | Sentinel-2 water | Interpretation |
|---|---|---|
| Indus riverbed | 65% | Mostly correct. Sandy bed already dark pre-event, so no change signal |
| Kirthar foothills | 3% (96% bare) | False alarms on smooth dry ground |
| Centre (crops, ponds) | 45% | Mixed |

<p align="center"><img src="docs/figures/sentinel2_check.png" width="720" alt="Sentinel-2 false colour with U-Net-only pixels"></p>

## Reproduce

1. `gee/export_sindh_for_unet.js`: export the post-event VV/VH stack, the change-detection map and the masks to Google Drive.
2. `notebooks/stage2_unet_sen1floods11.ipynb`: open in Colab with a GPU; it downloads Sen1Floods11, trains, scores and runs on Sindh.
3. Upload `sindh_unet_vs_threshold_2022.tif` (from step 2) and `data/UNOSAT_S2_20220831_flood_10m.tif` as Earth Engine assets.
4. `gee/accuracy_vs_unosat.js`, `gee/measure_sentinel2_agreement.js`, `gee/check_sentinel2_sept2022.js`: run the evaluation.
5. `gee/export_flood_timeseries.js`: 12-day flood time series and exact area per window (`data/sindh_flood_area_by_window_2022.csv`).
6. `docs/scripts/make_animation.py`: renders the animation from that export (matplotlib + ffmpeg).

## Repository layout

```
gee/          Earth Engine scripts (Code Editor, JavaScript)
notebooks/    U-Net training, evaluation and Sindh inference (Colab)
data/         UNOSAT reference raster (0 dry, 1 flood, 254 not analysed, 255 outside box); flooded area per 12-day window
docs/figures/ Figures and animation used in this README
docs/scripts/ Figure and animation scripts
notes/        Working notes per stage
```

## Limitations

- One training run and seed; small training set with few South Asian chips.
- The UNOSAT reference is preliminary (not field-validated), from one date, and covers about half the comparison box.
- The post-event radar mosaic combines two acquisition dates, which leaves a visible seam.
- Sentinel-2 checks use a month-long composite while water was receding. Zones are rough rectangles.

## Next

- A bitemporal U-Net (pre- and post-event stacks), aiming for change detection's precision with the single-image model's recall.
- A hand-labelled Sindh validation set.

## Data and credits

- Contains modified Copernicus Sentinel-1 and Sentinel-2 data (2022), processed in Google Earth Engine.
- UNOSAT (2022). *Satellite detected water extent in Sindh Province, Pakistan as of 31 August 2022*, FL20220808PAK,
  via the Humanitarian Data Exchange. Preliminary analysis, not yet field-validated.
- Bonafilia, D., Tellman, B., Anderson, T., Issenberg, E. (2020). *Sen1Floods11: a georeferenced dataset to train and
  test deep learning flood algorithms for Sentinel-1.* CVPR Workshops.
- Pekel, J.-F. et al. (2016). High-resolution mapping of global surface water and its long-term changes. *Nature*.
  (JRC Global Surface Water.) HydroSHEDS DEM.
- Code is MIT-licensed. Data in `data/` remains under UNOSAT's terms. Earth Engine is used under its non-commercial terms.
