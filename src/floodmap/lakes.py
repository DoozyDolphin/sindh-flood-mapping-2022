"""Stage 3: high-mountain lake inventory, 2019-2025 (from gee/stage3_glacial_lakes.js).

    python -m floodmap.lakes            # summary + writes data/stage3_lakes_analysed.csv

Each row of data/gb_glacial_lakes_2019_2025.csv is one water body (>= 100 px at 10 m in at least one year) with its
late-summer (1 Aug - 15 Oct) water area per year. Year-to-year noise is large for some lakes (snow, ice, cloud and
shadow in a composite), so trends are fitted over all seven years instead of comparing two end years.
"""
from __future__ import annotations

import sys
from pathlib import Path

import numpy as np
import pandas as pd

DATA = Path(__file__).resolve().parents[2] / 'data'
YEARS = list(range(2019, 2026))
COLS = [f'w{y}' for y in YEARS]
MIN_KM2 = 0.05        # lakes analysed for trends: at least 0.05 km2 (5 ha) in some year ...
MIN_YEARS = 6         # ... and seen (area > 0) in at least 6 of 7 years
NEAR_GLACIER_M = 2000  # "glacier-fed / glacial" proxy: within 2 km of a GLIMS outline


def load(path: Path | None = None) -> pd.DataFrame:
    return pd.read_csv(path or DATA / 'gb_glacial_lakes_2019_2025.csv')


def fit_trends(d: pd.DataFrame) -> pd.DataFrame:
    """Least-squares slope of area vs year per lake, its p-value, and the coefficient of variation."""
    from scipy import stats
    a = d[COLS].to_numpy(float)
    out = d.copy()
    res = [stats.linregress(YEARS, row) for row in a]
    out['slope_m2_per_yr'] = [r.slope * 1e6 for r in res]
    out['trend_p'] = [r.pvalue for r in res]
    mean = a.mean(1)
    out['cv'] = np.where(mean > 0, a.std(1) / np.where(mean > 0, mean, 1), np.nan)
    out['years_seen'] = (a > 0).sum(1)
    out['mean_km2'] = mean
    return out


def bh_qvalues(p: np.ndarray) -> np.ndarray:
    """Benjamini-Hochberg adjusted p-values (false discovery rate)."""
    p = np.asarray(p, float)
    n = len(p)
    order = np.argsort(p)
    q = p[order] * n / np.arange(1, n + 1)
    q = np.minimum.accumulate(q[::-1])[::-1]
    out = np.empty(n)
    out[order] = np.clip(q, 0, 1)
    return out


def analysable(t: pd.DataFrame) -> pd.Series:
    return (t.max_km2 >= MIN_KM2) & (t.years_seen >= MIN_YEARS)


def classify(t: pd.DataFrame, fdr: float = 0.10) -> pd.Series:
    """'growing' / 'shrinking' / 'no clear trend' for analysed lakes, 'not analysed' for small or patchy ones.

    A trend counts only if it survives a Benjamini-Hochberg false-discovery-rate cut over all analysed lakes
    (default 10%), because hundreds of lakes are tested at once.
    """
    ok = analysable(t)
    q = pd.Series(np.nan, index=t.index)
    q[ok] = bh_qvalues(t.loc[ok, 'trend_p'].to_numpy())
    cls = np.where(~ok, 'not analysed',
                   np.where(q < fdr, np.where(t.slope_m2_per_yr > 0, 'growing', 'shrinking'), 'no clear trend'))
    return pd.Series(cls, index=t.index, name='trend_class')


def add_context(t: pd.DataFrame, raster: Path | None = None, codes: Path | None = None) -> pd.DataFrame:
    """Sample distance-to-glacier and admin area (gee/stage3_lake_context.js export) at each lake. Needs rasterio."""
    import rasterio
    from rasterio.warp import transform as warp
    raster = raster or DATA / 'gb_lakes_context_200m.tif'
    codes = codes or DATA / 'gb_lakes_adm_codes.csv'
    with rasterio.open(raster) as src:
        xs, ys = warp('EPSG:4326', src.crs, t.lon.tolist(), t.lat.tolist())
        vals = np.array([v for v in src.sample(zip(xs, ys))])
    t = t.copy()
    t['dist_to_glacier_m'] = vals[:, 0]
    t['adm1_code'] = vals[:, 1]
    names = pd.read_csv(codes)
    t = t.merge(names[['adm1_code', 'adm1', 'adm0']], on='adm1_code', how='left')
    t['near_glacier'] = t.dist_to_glacier_m <= NEAR_GLACIER_M
    return t


def precision_from_stable_lakes(t: pd.DataFrame, n: int = 20) -> float:
    """Median coefficient of variation over the n largest lakes seen in all 7 years: an upper bound on measurement noise."""
    big = t[(t.years_seen == 7)].nlargest(n, 'mean_km2')
    return float(big.cv.median())


def summary(t: pd.DataFrame) -> dict:
    totals = t[COLS].sum()
    from scipy import stats
    r = stats.linregress(YEARS, totals.to_numpy())
    cls = t.trend_class.value_counts()
    s = dict(water_bodies=len(t), analysed=int((t.trend_class != 'not analysed').sum()),
             growing=int(cls.get('growing', 0)), shrinking=int(cls.get('shrinking', 0)),
             no_clear_trend=int(cls.get('no clear trend', 0)),
             total_km2_min=round(float(totals.min()), 1), total_km2_max=round(float(totals.max()), 1),
             total_km2_year_max=int(totals.idxmax()[1:]), total_trend_km2_per_yr=round(float(r.slope), 2),
             total_trend_p=round(float(r.pvalue), 2),
             stable_lake_cv=round(precision_from_stable_lakes(t), 4),
             nominal_p05_growing=int((analysable(t) & (t.trend_p < 0.05) & (t.slope_m2_per_yr > 0)).sum()),
             nominal_p05_shrinking=int((analysable(t) & (t.trend_p < 0.05) & (t.slope_m2_per_yr < 0)).sum()),
             expected_false_p05=round(0.05 * int(analysable(t).sum()), 1))
    if 'near_glacier' in t:
        a = t[t.trend_class != 'not analysed']
        s.update(analysed_near_glacier=int(a.near_glacier.sum()),
                 growing_near_glacier=int(((a.trend_class == 'growing') & a.near_glacier).sum()))
    return s


def main(argv=None) -> int:
    t = fit_trends(load())
    t['trend_class'] = classify(t)
    if (DATA / 'gb_lakes_context_200m.tif').exists() and (DATA / 'gb_lakes_adm_codes.csv').exists():
        t = add_context(t)
    for k, v in summary(t).items():
        print(f'{k:<26} {v}')
    t.to_csv(DATA / 'stage3_lakes_analysed.csv', index=False, float_format='%.6g')
    return 0


if __name__ == '__main__':
    sys.exit(main())
