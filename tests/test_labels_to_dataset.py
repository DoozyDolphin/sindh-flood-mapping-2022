"""End to end: labeller JSON + scene GeoTIFF -> Sen1Floods11-style chips, on a small synthetic scene."""
import csv
import importlib.util
import json
from pathlib import Path

import numpy as np
import pytest

rasterio = pytest.importorskip('rasterio')
from rasterio.transform import from_origin  # noqa: E402

from floodmap.labels import CELL, N, rle_encode  # noqa: E402

ROOT = Path(__file__).resolve().parents[1]


def load_converter():
    spec = importlib.util.spec_from_file_location('l2d', ROOT / 'tools' / 'labels_to_dataset.py')
    mod = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(mod)
    return mod


@pytest.fixture
def scene(tmp_path):
    """3 x 2 chips of 512 px in UTM 42N; VV encodes the pixel's column so we can check the window position."""
    x0, ytop = 600_000, 2_960_000
    h, w = 2 * N, 3 * N
    rows, cols = np.mgrid[:h, :w]
    bands = np.zeros((9, h, w), np.int16)
    bands[0] = cols % 30000          # VV_x100 = global column
    bands[1] = rows % 30000          # VH_x100 = global row
    bands[2:8] = 500
    bands[0, :3, :3] = -32768        # a few no-data pixels in the top-left chip
    d = tmp_path / 'scenes'
    d.mkdir()
    with rasterio.open(d / 'sindh_label_scene_20220830.tif', 'w', driver='GTiff', height=h, width=w, count=9,
                       dtype='int16', crs='EPSG:32642', transform=from_origin(x0, ytop, 10, 10), nodata=-32768) as f:
        f.write(bands)
    return d, x0, ytop


def test_chip_lands_on_the_right_pixels(tmp_path, scene):
    scenes, x0, ytop = scene
    # chip in column 1, row 0 of the scene: lower-left corner
    e, n = x0 + CELL, ytop - CELL
    lab = np.zeros((N, N), np.int8)
    lab[100:200, 50:300] = 1
    lab[0:10] = -1
    lab_b = lab.copy()
    lab_b[100:200, 250:300] = 0      # repeat labelling disagrees on a strip
    recs = [dict(chip_id='c1', date='20220830', e=float(e), n=float(n), status='done', stratum='open', rle=rle_encode(lab)),
            dict(chip_id='c1', date='20220830', e=float(e), n=float(n), status='done', pass_='B', rle=rle_encode(lab_b)),
            dict(chip_id='c2', date='20220830', e=float(x0), n=float(ytop - CELL), status='wip', rle=rle_encode(lab))]
    recs[1]['pass'] = recs[1].pop('pass_')
    (tmp_path / 'labels.json').write_text(json.dumps({'labels': recs}))
    out = tmp_path / 'out'

    load_converter().main(str(tmp_path / 'labels.json'), str(scenes), str(out))

    with rasterio.open(out / 'S1Hand' / 'c1_S1Hand.tif') as s1, rasterio.open(out / 'LabelHand' / 'c1_LabelHand.tif') as lb:
        vv = s1.read(1)
        assert vv[0, 0] == pytest.approx(N / 100)          # first column of chip 1 is scene column 512
        assert s1.bounds.left == e and s1.bounds.bottom == n
        assert np.array_equal(lb.read(1), lab)
    rows = list(csv.DictReader(open(out / 'chips.csv')))
    assert [r['chip_id'] for r in rows] == ['c1']            # 'wip' chip skipped without --all
    assert float(rows[0]['water_pct']) == pytest.approx(100 * (lab == 1).mean(), abs=0.01)
    assert float(rows[0]['self_agreement_iou']) == pytest.approx(0.8, abs=1e-3)   # 20000 / 25000 water pixels agree


def test_nodata_becomes_nan(tmp_path, scene):
    scenes, x0, ytop = scene
    rec = dict(chip_id='c0', date='20220830', e=float(x0), n=float(ytop - CELL), status='done',
               rle=rle_encode(np.zeros((N, N), np.int8)))
    (tmp_path / 'labels.json').write_text(json.dumps({'labels': [rec]}))
    load_converter().main(str(tmp_path / 'labels.json'), str(scenes), str(tmp_path / 'o'))
    with rasterio.open(tmp_path / 'o' / 'S1Hand' / 'c0_S1Hand.tif') as s1:
        vv = s1.read(1)
    assert np.isnan(vv[:3, :3]).all() and not np.isnan(vv[3:, 3:]).any()
