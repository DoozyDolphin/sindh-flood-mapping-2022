"""Pixel scores for binary water maps.

These are the exact definitions used in notebooks/stage2*_*.ipynb, so numbers computed here match the notebooks.
Labels follow Sen1Floods11: 1 water, 0 not water, -1 (IGNORE) no data / unsure. Ignored pixels count for nothing.
"""
from __future__ import annotations

import numpy as np

IGNORE = -1


def confusion(pred: np.ndarray, label: np.ndarray) -> np.ndarray:
    """Return [true positives, false positives, false negatives] for water, skipping ignored label pixels.

    ``pred`` is 1 for water (anything else is not water); ``label`` uses 1 / 0 / -1.
    Counts can be summed over chips before scoring ("pixel counts summed over each split").
    """
    pred = np.asarray(pred)
    label = np.asarray(label)
    if pred.shape != label.shape:
        raise ValueError(f'shape mismatch: pred {pred.shape} vs label {label.shape}')
    valid = label != IGNORE
    p, t = (pred == 1) & valid, (label == 1) & valid
    return np.array([(p & t).sum(), (p & ~t).sum(), (~p & t & valid).sum()], np.int64)


def scores(c) -> dict:
    """IoU, precision, recall and F1 from [tp, fp, fn]. Empty denominators give 0, as in the notebooks."""
    tp, fp, fn = (int(x) for x in c)
    pr = tp / max(tp + fp, 1)
    rc = tp / max(tp + fn, 1)
    return dict(IoU=tp / max(tp + fp + fn, 1), precision=pr, recall=rc, F1=2 * pr * rc / max(pr + rc, 1e-9))


def score_maps(pred, label) -> dict:
    """Convenience: scores(confusion(pred, label))."""
    return scores(confusion(pred, label))
