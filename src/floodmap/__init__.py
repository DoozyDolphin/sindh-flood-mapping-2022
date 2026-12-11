"""Shared code for the Sindh 2022 flood-mapping project: scoring, label encoding, and result checks."""
from .labels import rle_decode, rle_encode, split_for, water_iou
from .metrics import IGNORE, confusion, score_maps, scores

__all__ = ['IGNORE', 'confusion', 'scores', 'score_maps', 'rle_encode', 'rle_decode', 'split_for', 'water_iou']
__version__ = '0.2.0'
