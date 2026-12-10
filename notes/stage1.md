# Stage 1 — 2022 Sindh Flood Mapping (Sentinel-1 SAR)

**Started:** 10 Dec 2026
**Tool:** Google Earth Engine Code Editor (project: Sindh 2022 Floods, Community tier)
**Scripts:** `gee/flood_2022_sindh.js`, `gee/flood_duration_2022.js`

---

## 1. Study area

- **Region:** Dadu district / Manchar Lake, Sindh
- **Bounding box:** 67.2°E – 68.4°E, 26.0°N – 27.4°N (about 120 × 155 km, ~18,500 km²)
- **Why here:** among the worst-hit areas in 2022; Manchar Lake overflowed and the plain west of the Indus stayed flooded for months.

---

## 2. Method

1. **Data:** Sentinel-1 GRD radar (`COPERNICUS/S1_GRD`), IW mode, VV polarisation, DESCENDING orbit.
2. **Why radar:** sees through monsoon clouds. Calm water reflects the signal away from the satellite, so it appears dark.
3. **Change detection:** compare a dry-season "before" image with a flood-period "after" image.
   A pixel is flooded if it got at least 3 dB darker **and** is darker than -16 dB.
4. **Speckle filter:** 50 m focal median to reduce radar noise.
5. **Clean-up:**
   - Removed permanent water (JRC Global Surface Water, water ≥ 10 months/year), so the normal Indus and Manchar Lake don't count.
   - Removed slopes > 5° (HydroSHEDS DEM), because radar shadows in hills look like water.
   - Removed isolated specks (< 8 connected pixels).
6. **Flood duration (Stage 1b):** ran the same detection on 15 windows of 12 days each (1 Jul – late Dec 2022), counted how many windows each pixel was flooded, × 12 = approximate days underwater.

---

## 3. Results

### Run 1 — peak flood extent
| Setting | Value |
|---|---|
| Before window | 1 May – 15 Jun 2022 |
| After window | 25 Aug – 15 Sep 2022 |
| Orbit pass | DESCENDING |
| DIFF_THRESHOLD | -3 dB |
| WATER_THRESHOLD | -16 dB |
| Smoothing | 50 m |
| **Flooded area** | **3,801 km²** (~20% of the study area) |

### Run 2 — flood duration map
- **Longest flooding (dark navy):** the plain **west of the Indus** (Johi / Mehar / Khairpur Nathan Shah area). Water ran off the Kirthar hills, pooled against high ground and couldn't drain. Likely **months** underwater.
- **Manchar Lake:** dark ring around the lake. It swelled far beyond its normal shoreline and stayed large for a long time.
- **Indus floodplain (middle):** light blue, braided pattern. Water came and went faster because it could flow downstream.
- **Western edge:** sharp boundary where land rises into the hills, which shows the slope filter working.
- **Scattered dark blobs in the east:** uncertain. Could be real low-lying pools, or rice paddies, ponds or permanently wet fields (possible false positives). **To check.**

### Chart: flooded area over time
Approximate values read from the chart (12-day windows, start date shown):

| Window start | Flooded area (km²) |
|---|---|
| 1 Jul | ~50 |
| 13 Jul | ~150 |
| 25 Jul | ~750 |
| 6 Aug | ~750 |
| 18 Aug | ~1,000 |
| 30 Aug | **~3,600 (peak)** |
| 11 Sep | ~3,550 |
| 23 Sep | ~2,500 |
| 5 Oct | ~2,100 |
| 17 Oct | ~1,850 |
| 29 Oct | ~1,700 |
| 10 Nov | ~1,450 |
| 22 Nov | ~1,250 |
| 4 Dec | ~1,050 |
| 16 Dec | ~900 |

- **Peak:** 30 Aug – 22 Sep window pair, ~3,600 km². Matches Run 1 (3,801 km²), so the two methods agree.
- **Rise:** small rise late July (first monsoon spells), then a big jump at the end of August.
- **Below half the peak:** around early-to-mid October.
- **Still flooded mid-December:** ~900 km², nearly 4 months after the peak.
- Windows with 0 images (no data): ________ (re-run with the lighter print line)
- Note: first run hit "Earth Engine memory capacity exceeded" on the images-per-window print and the study-area outline. Fixed with a lighter print and `.style()` outline.

---

## 4. Threshold experiments

| DIFF | WATER | Flooded area (km²) | Notes (closer/further from official map?) |
|---|---|---|---|
| -3 | -16 | 3,801 | baseline |
| -2 | -16 | | |
| -5 | -16 | | |
| -3 | -14 | | |
| -3 | -18 | | |

**Best-looking settings:** ________

---

## 5. Accuracy check (TO DO)

- [ ] Find the **UNOSAT** or **Copernicus EMS** 2022 flood map for Dadu (search "UNOSAT Pakistan flood 2022 Dadu" / "Copernicus EMS Pakistan 2022")
- [ ] Compare side by side with my map
- [ ] Add a **Sentinel-2 true-colour** layer from a clear day in Sep 2022 and compare with my blue areas
- [ ] Check the scattered dark blobs in the east: real flooding or false positives?
- [ ] Check flooded towns and villages: are they missed?

**Where my map shows MORE water than the reference:** ________

**Where my map shows LESS water than the reference:** ________

---

## 6. Limitations

- **Thresholds are hand-picked** (-3 dB, -16 dB). The result changes noticeably when they change.
- **Flooded towns can be missed:** buildings bounce radar back, so flooded built-up areas don't look dark.
- **Wet soil, rice paddies and smooth surfaces** can be mistaken for water (overestimation).
- **Coverage gaps:** only one Sentinel-1 satellite was working in 2022 (Sentinel-1B failed in Dec 2021), so some 12-day windows may have partial or no coverage, and durations there will be too low. Check the "Times observed" layer.
- **Duration is approximate:** it counts flooded windows × 12 days, so the true duration could differ by up to ~12 days at each end.
- **Permanent water masked:** water inside Manchar Lake's normal extent is not counted, only the extra water.

---

## 7. Things I learned

- Radar (SAR) sees through clouds; water = dark because calm water reflects the signal away like a mirror.
- Change detection (before vs after) is more reliable than one image, because some things are always dark (roads, sand, shadows).
- Before and after images must use the **same orbit direction**, or they won't line up.
- The clean-up steps (permanent water, slopes, specks) matter as much as the detection itself.
- Earth Engine runs on Google's servers, so normal JavaScript `if` statements can't skip missing data. Use tricks like merging a blank placeholder image.
- Always show coverage next to results. It's an honesty check that builds trust.

---

## 8. Outputs

- [ ] Exported `sindh_flood_2022` (GeoTIFF) to Google Drive
- [ ] Exported `sindh_flood_duration_2022` (GeoTIFF) to Google Drive
- [x] Area-over-time chart produced (save the screenshot in this folder)

---

## 9. Next steps

1. **Accuracy check** against UNOSAT / Copernicus EMS and Sentinel-2 (section 5).
2. **Stage 2 — deep learning:** train a U-Net on **Sen1Floods11** (446 hand-labelled chips; ~4,385 more with automatic "weak" labels) in Google Colab (free GPU). Test on Sindh. Compare against the threshold method and report accuracy.
3. **Stage 3 — glacial lake monitor:** map every glacial lake in Gilgit-Baltistan season by season and flag fast-growing ones.
4. **Stage 4 — risk + exposure:** elevation, rivers, rainfall, then overlay villages, roads and farmland.
5. **Stage 5 — relief map / early warning product** for real users.

### Ideas to try later
- Overlay population data to estimate how many people lived in flooded areas.
- "Last date flooded" map: when did the water finally drain in each place?
- Extend the time series into early 2023 to see where water lingered longest.
