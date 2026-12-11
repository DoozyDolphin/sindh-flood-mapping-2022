# Stage 2b — does a U-Net that sees the before-flood image do better?

Run: 11 Dec 2026, Colab T4, `notebooks/stage2b_bitemporal_unet.ipynb`.

## Question

Stage 2's U-Net sees only the post-event Sentinel-1 image (VV, VH). Change detection (Stage 1) works because it
compares *before* and *after*. Does giving the U-Net the before image too (4 bands) close its failures, especially in
Pakistan?

## Setup

- Data: Sen1Floods11 hand-labelled chips (train 252 / valid 89 / test 90 / Bolivia 15).
- Pre-event image per chip: Sentinel-1 median 150–60 days before the chip's event date, same relative orbit where
  available, fetched with `ee.data.computePixels` on each chip's exact grid. 446/446 chips, 0% missing pixels.
- Model: U-Net, ResNet-34 encoder, ImageNet weights, 40 epochs, best epoch on validation IoU.
- Variants: `post` (VV, VH) and `post+pre` (VV, VH, VV_pre, VH_pre), 3 seeds each.
- Sindh: post-event export from Stage 2 (30 Aug – 11 Sep 2022), pre-event median 2 Apr – 1 Jul 2022, descending
  orbit 78. Each variant is a 3-seed ensemble (mean probability > 0.5), scored against the UNOSAT 31 Aug 2022 extent.

## Results

![Stage 2b result](../docs/figures/stage2b_pre_event.png)

| Split | post IoU (mean ± SD) | post+pre IoU (mean ± SD) | Change |
|---|---|---|---|
| Sen1Floods11 test (90 chips) | 0.676 ± 0.010 | 0.683 ± 0.012 | +0.007 |
| Bolivia (15 chips, unseen region) | 0.564 ± 0.079 | 0.631 ± 0.048 | +0.066 |
| Pakistan test chips (6) | 0.382 | 0.291 | −0.091 |
| Sindh 2022 vs UNOSAT (ensemble) | 0.823 | 0.807 | −0.016 |

Sindh vs UNOSAT, full scores:

| Method | Flood km² | IoU | Precision | Recall |
|---|---|---|---|---|
| Change detection (Stage 1) | 1,007 | 0.735 | 0.965 | 0.755 |
| U-Net post | 1,395 | 0.823 | 0.868 | 0.940 |
| U-Net post+pre | 1,408 | 0.807 | 0.855 | 0.935 |

Best validation IoU by run: post 0.665 / 0.671 / 0.670; post+pre 0.702 / 0.704 (seed 2's value is in the notebook log). Per-seed test and Bolivia scores: `data/stage2b/labelled_scores.csv`.

## What it means

1. **On the in-region test set the before image changes nothing measurable** (+0.007, inside seed noise of ~0.01).
2. **On Bolivia, a region the model never saw, it helps** (+0.066; better in every seed, and the spread between seeds
   shrinks from 0.079 to 0.048). Most of the gain is recall (0.71 → 0.81). Only 3 seeds and 15 chips, so this is
   suggestive, not proof.
3. **On Pakistan it does not help, and may hurt** (6 chips: 0.38 → 0.29; Sindh vs UNOSAT: 0.823 → 0.807).
4. So the Pakistan failures are **not** caused by the model lacking before/after context. The likelier cause is that
   Sen1Floods11 has almost no training examples that look like Sindh: arid floodplain, braided riverbeds, saline and
   bare flats that are dark in radar without being water. That is the case for **hand-labelling Pakistan chips**
   (`docs/labelling_protocol.md`, the labeller tool), not for a bigger or more complex model.

## Caveats

- 3 seeds is the minimum for a spread; differences under ~0.02 on the test split are not meaningful.
- Pakistan test = 6 chips from one event; Sindh = one scene. Indicative only.
- Change detection scores IoU 0.735 here vs 0.721 in Stage 2. This notebook scores everything on the U-Net export grid
  (UNOSAT resampled to it), while Stage 2 scored on UNOSAT's own 10 m grid. Compare methods within one table, not
  across the two.
- The 3-seed ensemble (0.823) is a little above Stage 2's single model (0.816): ensembling helps slightly.

## Next

- Label Pakistan chips (93 exported, 5 strata) and retrain with them mixed in. Headline test: Pakistan IoU and
  Sindh-vs-UNOSAT, with the same 3-seed protocol.
- Keep the pre-event branch as an option: it may help once the model has seen Pakistan-like ground.
