import numpy as np
import pytest

from floodmap.metrics import IGNORE, confusion, score_maps, scores


def test_hand_counted_example():
    label = np.array([[1, 1, 0, 0],
                      [1, 0, 0, IGNORE]])
    pred = np.array([[1, 0, 1, 0],
                     [1, 0, 0, 1]])        # last pixel is ignored even though predicted water
    assert confusion(pred, label).tolist() == [2, 1, 1]
    s = scores([2, 1, 1])
    assert s['IoU'] == pytest.approx(2 / 4)
    assert s['precision'] == pytest.approx(2 / 3)
    assert s['recall'] == pytest.approx(2 / 3)
    assert s['F1'] == pytest.approx(2 / 3)


def test_perfect_and_all_wrong():
    lab = np.array([0, 1, 1, 0])
    assert score_maps(lab, lab)['IoU'] == 1.0
    assert score_maps(1 - lab, lab)['IoU'] == 0.0


def test_ignored_pixels_never_count():
    lab = np.full((8, 8), IGNORE)
    assert confusion(np.ones((8, 8)), lab).tolist() == [0, 0, 0]


def test_empty_denominators_match_notebook_convention():
    # a chip with no water in label or prediction scores 0, not NaN (the notebooks use max(x, 1))
    assert scores([0, 0, 0]) == {'IoU': 0.0, 'precision': 0.0, 'recall': 0.0, 'F1': 0.0}


def test_counts_sum_over_chips():
    rng = np.random.default_rng(0)
    labs = [rng.integers(-1, 2, (16, 16)) for _ in range(5)]
    preds = [rng.integers(0, 2, (16, 16)) for _ in range(5)]
    summed = sum(confusion(p, l) for p, l in zip(preds, labs))
    assert summed.tolist() == confusion(np.stack(preds), np.stack(labs)).tolist()


def test_non_one_prediction_values_are_not_water():
    lab = np.array([1, 1])
    assert confusion(np.array([2, 255]), lab).tolist() == [0, 0, 2]


def test_shape_mismatch_raises():
    with pytest.raises(ValueError):
        confusion(np.zeros(3), np.zeros(4))
