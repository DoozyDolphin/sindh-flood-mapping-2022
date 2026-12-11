# Stage 3 (first pass) — high-mountain lakes, 2019–2025

Run: 11 Dec 2026. `gee/stage3_glacial_lakes.js` → `data/gb_glacial_lakes_2019_2025.csv` (50 min export);
analysis `python -m floodmap.lakes` (`src/floodmap/lakes.py`); figure `docs/scripts/make_stage3_figure.py`.

## Method

- Box 72.5–77.8°E, 34.5–37.1°N. **This is a rectangle, not Gilgit-Baltistan**: it also covers parts of Chitral
  (Khyber Pakhtunkhwa), Afghanistan's Wakhan corridor, and areas administered by India. Lakes get an administrative
  label from FAO GAUL in `gee/stage3_lake_context.js` (names as GAUL gives them; no position on any territory).
- Water each year = Sentinel-2 median, 1 Aug – 15 Oct, cloud-masked with SCL; NDWI > 0.25, MNDWI > 0, blue < 0.25
  (not snow), slope < 12°, elevation ≥ 2,500 m (Copernicus GLO-30). (Thresholds loosened from 0.20 / 0.20 after Borith
  Lake, MNDWI 0.13, was missed.)
- A lake = a connected patch of ≥ 100 pixels (0.01 km²) of water in **any** year, vectorised once; its area is then
  summed for each year.
- Trend per lake: least-squares slope of area over all 7 years. Tested only for lakes ≥ 0.05 km² seen in ≥ 6 years
  (363 lakes). Because 363 tests are run at once, a trend counts only if it survives a Benjamini–Hochberg
  false-discovery-rate cut of 10%.

## Results

![Stage 3 lakes](../docs/figures/stage3_lakes.png)

- **2,689 water bodies**; total late-summer water 68–87 km² a year.
- **No regional trend:** −1.4 km²/yr, p = 0.32. 2022 is the highest year (87 km²); 2023 and 2025 the lowest.
- **Measurement precision is good when the lake is visible:** 7 of the 20 largest lakes vary by under 2% between
  years (Karambar Lake, ~2.5 km² at 4,287 m: 2.48–2.52 km² in 2019–2024). Others swing by 30–70% (frozen or snowy in
  some composites, or genuinely seasonal), which is why two-year comparisons are unreliable.
- **Trends:** at p < 0.05, 41 lakes grow and 12 shrink, but about 18 would pass by chance alone. After the
  false-discovery correction, **7 grow and 1 shrinks**. The other 355 show no clear trend over 7 years.
- One growing lake (36.17°N, 72.95°E, 2,895 m) goes from no water in 2019 to 0.06 km² in 2025, so a lake that
  **appeared**. It sits 4.4 km from the nearest mapped glacier, so it is probably not a glacial lake; it needs checking
  against imagery before it is called anything.

### Glacier-adjacent lakes

Distance to the nearest GLIMS glacier outline, sampled from `data/gb_lakes_context_200m.tif` (200 m grid). Spot
checks: Satpara reservoir 5.9 km and Sheosar Lake on the Deosai plateau 7.7 km (both non-glacial, correctly far);
Karambar Lake 1.8 km and Borith Lake 1.1 km (glacier-adjacent, correctly near).

- **58% of water bodies lie within 2 km of a glacier.** Of the 363 testable lakes, 268 do.
- **That subset has no overall trend either:** total area 44–54 km² a year, slope +0.45 km²/yr, p = 0.46.
- Re-running the false-discovery correction within the subset: **3 growing, 0 shrinking.**
- Of the 8 trend lakes overall, 4 are within 2 km of a glacier (one touches one); the fastest growers (both near
  36.17°N, 72.8–73.0°E) are 4–5 km away.
- "Within 2 km of a glacier outline" is a proxy for glacier-fed, not proof: it misses lakes fed by distant glaciers and
  includes lakes beside, but not fed by, a glacier.

## What this does and doesn't show

- It does **not** show "glacial lakes in Pakistan are growing". Seven years of late-summer composites are too short and
  too noisy for that, and the inventory is not yet limited to glacier-fed lakes (Satpara reservoir is in it).
- It **does** give a repeatable inventory with a stated precision, and a short list of lakes that grew steadily every
  year. That list is what deserves a closer look: imagery, distance to the glacier front, what sits downstream.

## Next

- **FAO GAUL 2015 cannot label Gilgit-Baltistan.** Its admin table for the box (`data/gb_lakes_adm_codes.csv`) has
  Tajikistan, Afghanistan, China, Pakistan's "North-West Frontier" (Khyber Pakhtunkhwa's former name), and five units
  coded "Jammu and Kashmir / administrative unit not available", flagged as disputed. GAUL keeps no names below that
  level. To report lakes by administrative area, use a boundary set with level-1 names (e.g. geoBoundaries), state
  its source on every table, and take no position on disputed boundaries.
- Check the 8 trend lakes and the "new" lake in Sentinel-2 true colour, year by year.
- Longer record: add Landsat 8/9 (2013–2018) for a 13-year series; trends on 7 points are weak.
- Downstream exposure for the growing lakes (settlements, roads, bridges in the valley below): the GLOF part of Stage 4.
