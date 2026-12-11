"""Turn labels from the Sindh flood labeller into a Sen1Floods11-style dataset.

    python labels_to_dataset.py labels.json scenes_dir out_dir [--all]

labels.json  export from the labeller ("Export labels")
scenes_dir   folder holding the sindh_label_scene_YYYYMMDD.tif files
out_dir      receives S1Hand/, LabelHand/, S2Hand/, chips.csv and agreement.csv

Only chips marked "done" are written unless --all is given. Label values follow
Sen1Floods11: 1 water, 0 not water, -1 no data / unsure.
Train/test split is by location (blocks of 2 x 2 chips, about 10 x 10 km), so
neighbouring chips never land on both sides of the split.
"""
import json, sys, os, glob, csv, hashlib
import numpy as np, rasterio
from rasterio.windows import Window

N, CELL, NODATA = 512, 5120, -32768
BANDS = ['VV_x100', 'VH_x100', 'B2', 'B3', 'B4', 'B8', 'B11', 'SCL', 'perm']


def unrle(s):
    a = np.empty(N * N, np.int8); i = 0
    for t in s.split('.'):
        v = {'w': 1, 'n': 0, 'u': -1}[t[0]]; n = int(t[1:], 36); a[i:i + n] = v; i += n
    assert i == N * N, 'label length mismatch'
    return a.reshape(N, N)


def split_for(e, n, test_share=0.4):
    """Deterministic spatial split on 2 x 2-chip blocks."""
    key = f'{e // (2 * CELL)}_{n // (2 * CELL)}'.encode()
    return 'test' if int(hashlib.md5(key).hexdigest(), 16) % 100 < test_share * 100 else 'train'


def iou_water(a, b):
    ok = (a >= 0) & (b >= 0)
    inter = ((a == 1) & (b == 1) & ok).sum(); union = (((a == 1) | (b == 1)) & ok).sum()
    return inter / union if union else float('nan')


def main(labels_path, scenes_dir, out_dir, write_all=False):
    recs = json.load(open(labels_path))['labels']
    scenes = {os.path.basename(p).split('_')[-1][:8]: p for p in glob.glob(os.path.join(scenes_dir, 'sindh_label_scene_*.tif'))}
    for d in ['S1Hand', 'LabelHand', 'S2Hand']: os.makedirs(os.path.join(out_dir, d), exist_ok=True)
    A = {r['chip_id']: r for r in recs if r.get('pass', 'A') == 'A'}
    Bp = {r['chip_id']: r for r in recs if r.get('pass') == 'B'}
    rows, agree = [], []
    for cid, r in sorted(A.items()):
        if r.get('status') != 'done' and not write_all: continue
        if r['date'] not in scenes: print('missing scene for', cid); continue
        src = rasterio.open(scenes[r['date']])
        col = round((r['e'] - src.transform.c) / 10); row = round((src.transform.f - (r['n'] + CELL)) / 10)
        win = Window(col, row, N, N); data = src.read(window=win)
        tr = src.window_transform(win)
        lab = unrle(r['rle']).astype(np.int16)
        vv, vh = data[0].astype(np.float32) / 100, data[1].astype(np.float32) / 100
        bad = data[0] == NODATA; vv[bad] = np.nan; vh[bad] = np.nan
        prof = dict(driver='GTiff', width=N, height=N, crs=src.crs, transform=tr, compress='deflate')
        with rasterio.open(os.path.join(out_dir, 'S1Hand', f'{cid}_S1Hand.tif'), 'w', count=2, dtype='float32', nodata=np.nan, **prof) as d:
            d.write(np.stack([vv, vh])); d.descriptions = ('VV', 'VH')
        with rasterio.open(os.path.join(out_dir, 'LabelHand', f'{cid}_LabelHand.tif'), 'w', count=1, dtype='int16', nodata=-1, **prof) as d:
            d.write(lab, 1)
        with rasterio.open(os.path.join(out_dir, 'S2Hand', f'{cid}_S2Hand.tif'), 'w', count=6, dtype='int16', nodata=NODATA, **prof) as d:
            d.write(data[2:8]); d.descriptions = tuple(BANDS[2:8])
        k = r.get('counts', {})
        row_ = dict(chip_id=cid, s1_date=r['date'], stratum=r.get('stratum', ''), e=r['e'], n=r['n'],
                    split=split_for(r['e'], r['n']), status=r.get('status'),
                    water_pct=round(100 * (lab == 1).mean(), 2), unsure_pct=round(100 * (lab == -1).mean(), 2),
                    notes=r.get('notes', ''))
        if cid in Bp:
            iou = iou_water(lab, unrle(Bp[cid]['rle'])); row_['self_agreement_iou'] = round(float(iou), 3)
            agree.append((cid, iou))
        rows.append(row_)
    with open(os.path.join(out_dir, 'chips.csv'), 'w', newline='') as f:
        cols = ['chip_id', 's1_date', 'stratum', 'e', 'n', 'split', 'status', 'water_pct', 'unsure_pct', 'self_agreement_iou', 'notes']
        w = csv.DictWriter(f, fieldnames=cols); w.writeheader(); [w.writerow({c: r.get(c, '') for c in cols}) for r in rows]
    print(f'{len(rows)} chips written ({sum(r["split"] == "train" for r in rows)} train, {sum(r["split"] == "test" for r in rows)} test)')
    if agree:
        vals = [v for _, v in agree if v == v]
        print(f'self-agreement (water IoU, pass A vs B) on {len(vals)} chips: mean {np.mean(vals):.3f}, min {np.min(vals):.3f}')
        with open(os.path.join(out_dir, 'agreement.csv'), 'w') as f:
            f.write('chip_id,water_iou\n' + ''.join(f'{c},{v:.4f}\n' for c, v in agree))


if __name__ == '__main__':
    a = [x for x in sys.argv[1:] if not x.startswith('--')]
    if len(a) != 3: print(__doc__); sys.exit(1)
    main(*a, write_all='--all' in sys.argv)
