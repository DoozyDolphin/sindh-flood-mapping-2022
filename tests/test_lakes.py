import numpy as np
import pandas as pd
import pytest

from floodmap import lakes

pytest.importorskip('scipy')


def test_bh_matches_hand_computation():
    p = np.array([0.01, 0.04, 0.03, 0.20])
    # sorted 0.01, 0.03, 0.04, 0.20 -> p*n/rank = 0.04, 0.06, 0.0533, 0.20 -> cumulative min from the top
    assert lakes.bh_qvalues(p) == pytest.approx([0.04, 0.0533333, 0.0533333, 0.20])


def test_bh_never_below_p_and_monotone():
    rng = np.random.default_rng(1)
    p = rng.uniform(size=200)
    q = lakes.bh_qvalues(p)
    assert (q >= p - 1e-12).all()
    order = np.argsort(p)
    assert (np.diff(q[order]) >= -1e-12).all()


def _lakes(rows):
    d = pd.DataFrame(rows, columns=lakes.COLS)
    d['lon'], d['lat'], d['elev'] = 75.0, 35.5, 4000.0
    d['max_km2'] = d[lakes.COLS].max(1)
    return d


def test_steady_growth_is_found_and_noise_is_not():
    rng = np.random.default_rng(0)
    rows = [[0.10 + 0.01 * i for i in range(7)]]                       # clean growth
    rows += [list(0.2 + rng.normal(0, 0.03, 7)) for _ in range(50)]   # noise around a constant
    t = lakes.fit_trends(_lakes(rows))
    cls = lakes.classify(t)
    assert cls.iloc[0] == 'growing'
    assert (cls.iloc[1:] == 'growing').sum() + (cls.iloc[1:] == 'shrinking').sum() <= 2


def test_small_or_patchy_lakes_are_not_analysed():
    rows = [[0.01] * 7,                              # too small
            [0.3, 0, 0, 0.3, 0, 0.3, 0.3]]           # seen in 4 years only
    t = lakes.fit_trends(_lakes(rows))
    assert (lakes.classify(t) == 'not analysed').all()


def test_real_inventory_summary_is_stable():
    t = lakes.fit_trends(lakes.load())
    t['trend_class'] = lakes.classify(t)
    s = lakes.summary(t)
    assert (s['water_bodies'], s['analysed'], s['growing'], s['shrinking']) == (2689, 363, 7, 1)
    assert s['total_trend_p'] > 0.05
