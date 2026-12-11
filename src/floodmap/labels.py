"""Label encoding shared with the browser labeller, and the spatial train/test split.

The labeller (Sindh flood labeller artifact) stores each 512 x 512 chip label as a run-length string:
runs joined by '.', each run = one letter for the value ('w' water 1, 'n' not water 0, 'u' unsure -1)
followed by the run length in base 36. Example: 'n7ps.w2s' = 10,000 x 0, then 100 x 1.
"""
from __future__ import annotations

import hashlib

import numpy as np

N = 512          # chip size in pixels
CELL = 5120      # chip size in metres (10 m pixels)
_CODE = {1: 'w', 0: 'n', -1: 'u'}
_VALUE = {v: k for k, v in _CODE.items()}
_DIGITS = '0123456789abcdefghijklmnopqrstuvwxyz'


def _b36(n: int) -> str:
    if n <= 0:
        raise ValueError('run length must be positive')
    s = ''
    while n:
        n, r = divmod(n, 36)
        s = _DIGITS[r] + s
    return s


def rle_encode(label: np.ndarray) -> str:
    """Encode a label array (values 1 / 0 / -1, any shape) exactly as the labeller's JavaScript ``rle()`` does."""
    a = np.asarray(label).ravel()
    if a.size == 0:
        raise ValueError('empty label')
    bad = ~np.isin(a, (1, 0, -1))
    if bad.any():
        raise ValueError(f'label values must be 1, 0 or -1, found {np.unique(a[bad])[:5]}')
    change = np.flatnonzero(np.diff(a)) + 1
    starts = np.concatenate([[0], change])
    lengths = np.diff(np.concatenate([starts, [a.size]]))
    return '.'.join(_CODE[int(a[s])] + _b36(int(n)) for s, n in zip(starts, lengths))


def rle_decode(s: str, n: int = N) -> np.ndarray:
    """Decode a labeller run-length string to an (n, n) int8 array. Raises if the runs don't add up to n * n."""
    out = np.empty(n * n, np.int8)
    i = 0
    for tok in s.split('.'):
        if not tok or tok[0] not in _VALUE:
            raise ValueError(f'bad run {tok!r}')
        k = int(tok[1:], 36)
        if i + k > n * n:
            raise ValueError('label longer than the chip')
        out[i:i + k] = _VALUE[tok[0]]
        i += k
    if i != n * n:
        raise ValueError(f'label length mismatch: {i} pixels, expected {n * n}')
    return out.reshape(n, n)


def split_for(e: float, n: float, test_share: float = 0.4) -> str:
    """Deterministic spatial split on blocks of 2 x 2 chips (~10 x 10 km), from the chip's lower-left UTM corner.

    Neighbouring chips in one block always land on the same side, so test chips are never next to train chips
    from the same block.
    """
    # Keep this expression byte-for-byte as in the first version: with float inputs it yields keys like '12.0_340.0',
    # and changing it would silently move chips between train and test.
    key = f'{e // (2 * CELL)}_{n // (2 * CELL)}'.encode()
    return 'test' if int(hashlib.md5(key).hexdigest(), 16) % 100 < test_share * 100 else 'train'


def water_iou(a: np.ndarray, b: np.ndarray) -> float:
    """Water IoU between two labels, ignoring pixels that are unsure (-1) in either. NaN if neither has water."""
    ok = (a >= 0) & (b >= 0)
    inter = ((a == 1) & (b == 1) & ok).sum()
    union = (((a == 1) | (b == 1)) & ok).sum()
    return float(inter / union) if union else float('nan')
