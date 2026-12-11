"""Repository banner / GitHub social preview (1280 x 640). Numbers come from data/ via floodmap.results."""
import sys
from pathlib import Path

import matplotlib.pyplot as plt
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'src'))
from floodmap import results  # noqa: E402

BG, TXT, TXT2, GRID, CYAN = '#0d1117', '#e6edf3', '#8b949e', '#21262d', '#2bd4f5'
FRAME = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / 'docs' / 'figures' / 'banner_map.png'

v = results.compute(include_raster=False)
sd = __import__('pandas').read_csv(ROOT / 'data' / 'stage2b' / 'sindh_vs_unosat.csv').set_index('method')
lakes_n = len(__import__('pandas').read_csv(ROOT / 'data' / 'gb_glacial_lakes_2019_2025.csv'))

fig = plt.figure(figsize=(12.8, 6.4), dpi=100, facecolor=BG)
fig.text(0.04, 0.87, 'Pakistan floods from space', fontsize=34, fontweight='bold', color=TXT)
fig.text(0.04, 0.80, 'Sentinel-1 radar · deep learning · checked against expert maps', fontsize=15, color=TXT2)

tiles = [
    (f"{sd.loc['U-Net post', 'IoU']:.2f}", 'U-Net agreement with UNOSAT\nexpert flood map (IoU, 1 = perfect)'),
    (f"{v['stage1_peak_km2']:,} km²", 'peak flooded area, Sindh 2022\n(30 Aug – 10 Sep)'),
    (f"{v['stage4_peak_people_millions']:.1f} M", 'people living in flooded areas\nat the peak (model estimate)'),
    (f"{lakes_n:,}", 'high-mountain lakes mapped\nyearly, 2019–2025'),
]
for i, (big, small) in enumerate(tiles):
    x, y = 0.04 + (i % 2) * 0.29, 0.55 - (i // 2) * 0.27
    fig.patches.append(plt.Rectangle((x - 0.012, y - 0.105), 0.27, 0.24, transform=fig.transFigure, facecolor='#161b22',
                                     edgecolor=GRID, linewidth=1.2, zorder=0))
    fig.text(x, y + 0.045, big, fontsize=30, fontweight='bold', color=CYAN)
    fig.text(x, y - 0.075, small, fontsize=11, color=TXT2, linespacing=1.4)

fig.text(0.04, 0.045, 'Every number is checked automatically against the data in the repo',
         fontsize=10.5, color=TXT2)

if FRAME.exists():
    im = Image.open(FRAME)
    ax = fig.add_axes([0.62, 0.06, 0.36, 0.9])
    ax.imshow(im)
    ax.axis('off')
    fig.text(0.80, 0.012, 'Sentinel-1 flood water (cyan), 5–16 Oct 2022', fontsize=9.5, color=TXT2, ha='center')
fig.savefig(ROOT / 'docs' / 'figures' / 'banner.png', facecolor=BG)
print('saved')
