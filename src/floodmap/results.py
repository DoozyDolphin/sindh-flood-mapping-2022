"""Recompute every headline number that can be derived from the files in data/, and check it against the README.

    python -m floodmap.results          # print the numbers and check them
    python -m floodmap.results --json   # machine-readable

Numbers that need a GPU or Earth Engine (U-Net training, scoring against UNOSAT in Earth Engine) can't be recomputed
here; their result tables are checked instead (data/stage2b/*.csv). The expected values live in EXPECTED below and are
the ones quoted in README.md and notes/.
"""
from __future__ import annotations

import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

DATA = Path(__file__).resolve().parents[2] / 'data'

# value quoted in README/notes, tolerance. Keep in sync with the text.
EXPECTED = {
    'stage1_peak_km2': (3863, 1),
    'stage1_peak_window_start': ('2022-08-30', None),
    'stage1_last_window_km2': (967, 1),
    'stage1_last_share_of_peak': (0.25, 0.01),
    'stage2b_test_iou_post': (0.676, 0.001),
    'stage2b_test_iou_postpre': (0.683, 0.001),
    'stage2b_bolivia_iou_post': (0.564, 0.001),
    'stage2b_bolivia_iou_postpre': (0.631, 0.001),
    'stage2b_pakistan_iou_post': (0.382, 0.001),
    'stage2b_pakistan_iou_postpre': (0.291, 0.001),
    'stage2b_sindh_iou_post': (0.823, 0.001),
    'stage2b_sindh_iou_postpre': (0.807, 0.001),
    'stage4_peak_people_millions': (1.20, 0.005),
    'stage4_peak_window_start': ('2022-09-11', None),
    'stage4_people_ge8_windows_thousands': (429, 1),
    'stage4_dadu_ge8_windows_thousands': (265, 1),
    # Stage 4 recomputes the flood mask on WorldPop's lat/long grid; its area is consistently a little higher
    'stage4_area_vs_stage1_rel_diff_from_peak_max': (0.040, 0.001),
    'stage4_area_vs_stage1_rel_diff_all_max': (0.107, 0.001),
    'stage4_area_vs_stage1_always_higher': (True, None),
}


def stage1() -> dict:
    a = pd.read_csv(DATA / 'sindh_flood_area_by_window_2022.csv')
    pk = a.loc[a.area_km2.idxmax()]
    last = a.iloc[-1]
    return dict(stage1_peak_km2=round(float(pk.area_km2)), stage1_peak_window_start=pk.start,
                stage1_last_window_km2=round(float(last.area_km2)),
                stage1_last_share_of_peak=round(float(last.area_km2 / pk.area_km2), 3))


def stage2b() -> dict:
    r = pd.read_csv(DATA / 'stage2b' / 'labelled_scores.csv')
    m = r.groupby(['split', 'variant']).IoU.mean()
    ev = pd.read_csv(DATA / 'stage2b' / 'per_event.csv').set_index('event')
    sd = pd.read_csv(DATA / 'stage2b' / 'sindh_vs_unosat.csv').set_index('method')
    return dict(stage2b_test_iou_post=round(m['test', 'post'], 3), stage2b_test_iou_postpre=round(m['test', 'post+pre'], 3),
                stage2b_bolivia_iou_post=round(m['bolivia', 'post'], 3),
                stage2b_bolivia_iou_postpre=round(m['bolivia', 'post+pre'], 3),
                stage2b_pakistan_iou_post=float(ev.loc['Pakistan', 'IoU_post']),
                stage2b_pakistan_iou_postpre=float(ev.loc['Pakistan', 'IoU_post+pre']),
                stage2b_sindh_iou_post=float(sd.loc['U-Net post', 'IoU']),
                stage2b_sindh_iou_postpre=float(sd.loc['U-Net post+pre', 'IoU']))


def stage4() -> dict:
    w = pd.read_csv(DATA / 'exposure_by_window_2022.csv')
    d = pd.read_csv(DATA / 'exposure_by_duration_2022.csv')
    t = w.groupby('start')[['people', 'flood_km2']].sum()
    s1 = pd.read_csv(DATA / 'sindh_flood_area_by_window_2022.csv').set_index('start')
    rel = t.flood_km2 / s1.area_km2 - 1
    from_peak = rel.loc[s1.area_km2.idxmax():]
    dadu = d.loc[d.district.str.startswith('Dadu'), 'people_ge8_windows'].sum()
    return dict(stage4_peak_people_millions=round(float(t.people.max()) / 1e6, 3),
                stage4_peak_window_start=t.people.idxmax(),
                stage4_people_ge8_windows_thousands=round(float(d.people_ge8_windows.sum()) / 1e3),
                stage4_dadu_ge8_windows_thousands=round(float(dadu) / 1e3),
                stage4_area_vs_stage1_rel_diff_from_peak_max=round(float(from_peak.max()), 3),
                stage4_area_vs_stage1_rel_diff_all_max=round(float(rel.max()), 3),
                stage4_area_vs_stage1_always_higher=bool((rel > 0).all()))


def unosat_raster() -> dict:
    """Summary of the UNOSAT reference raster (needs rasterio). 0 dry, 1 flood, 254 not analysed, 255 outside box."""
    import rasterio
    with rasterio.open(DATA / 'UNOSAT_S2_20220831_flood_10m.tif') as src:
        a = src.read(1)
        px_km2 = abs(src.transform.a * src.transform.e) / 1e6
    analysed = np.isin(a, (0, 1))
    return dict(unosat_analysed_km2=round(float(analysed.sum() * px_km2)),
                unosat_flood_km2=round(float((a == 1).sum() * px_km2)))


def compute(include_raster: bool = True) -> dict:
    out = {**stage1(), **stage2b(), **stage4()}
    if include_raster:
        try:
            out.update(unosat_raster())
        except ImportError:
            pass
    return out


def check(values: dict) -> list[str]:
    """Return a list of human-readable failures (empty = everything matches the quoted numbers)."""
    bad = []
    for k, (want, tol) in EXPECTED.items():
        got = values.get(k)
        if got is None:
            bad.append(f'{k}: missing')
        elif tol is None:
            if got != want:
                bad.append(f'{k}: got {got!r}, README says {want!r}')
        elif abs(float(got) - want) > tol + 1e-12:
            bad.append(f'{k}: got {got}, README says {want} (± {tol})')
    return bad


def main(argv=None) -> int:
    argv = sys.argv[1:] if argv is None else argv
    vals = compute()
    if '--json' in argv:
        print(json.dumps(vals, indent=2, default=str))
    else:
        w = max(map(len, vals))
        for k, v in vals.items():
            print(f'{k:<{w}}  {v}')
    bad = check(vals)
    if bad:
        print('\nMISMATCH with the quoted numbers:\n  ' + '\n  '.join(bad), file=sys.stderr)
        return 1
    print(f'\nAll {len(EXPECTED)} quoted numbers match the data.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
