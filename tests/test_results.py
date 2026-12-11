"""The numbers quoted in README.md and notes/ must match the data files in the repo."""
import pytest

from floodmap import results


@pytest.fixture(scope='module')
def values():
    return results.compute(include_raster=False)


def test_every_quoted_number_matches_the_data(values):
    assert results.check(values) == []


def test_stage4_area_tracks_stage1(values):
    # Known, documented offset (notes/stage4.md): Stage 4 runs 2-4% above Stage 1 from the peak on.
    # If a rerun pushes it past 5%, something changed in the pipeline.
    assert values['stage4_area_vs_stage1_rel_diff_from_peak_max'] < 0.05


def test_flood_receded_after_peak():
    import pandas as pd
    a = pd.read_csv(results.DATA / 'sindh_flood_area_by_window_2022.csv')
    after = a.loc[a.area_km2.idxmax():, 'area_km2'].to_numpy()
    assert (after[1:] <= after[:-1] * 1.01).all(), 'area should not grow again after the peak'


def test_check_reports_a_wrong_number():
    bad = dict(results.compute(include_raster=False), stage1_peak_km2=4000)
    assert any('stage1_peak_km2' in b for b in results.check(bad))
