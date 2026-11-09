"""Masked per-frame cross-entropy for padded phase batches.

Frames whose target is IGNORE_INDEX (padding, outside coverage, unknown time,
unobservable bottom) contribute nothing. The result is a weighted mean over
counted frames, so a batch's loss does not depend on how much padding it has.

All-ignored batch: PyTorch's built-in mean reduction would return NaN there.
This function instead returns a zero loss that is still connected to the
logits (backward gives zero gradients) together with `counted == 0`, so a
training loop can step safely and report the batch as carrying no labels.
"""
from __future__ import annotations

from typing import Sequence

import torch
from torch.nn import functional as F

from ..contracts import IGNORE_INDEX, ContractError


def class_weight_tensor(weights: Sequence[float] | None, num_classes: int) -> torch.Tensor | None:
    if weights is None:
        return None
    if len(weights) != num_classes or not all(isinstance(w, (int, float)) and w > 0 for w in weights):
        raise ContractError("loss.classWeights", f"expected {num_classes} positive numbers, got {weights!r}")
    return torch.tensor([float(w) for w in weights], dtype=torch.float32)


def masked_cross_entropy(
    logits: torch.Tensor, targets: torch.Tensor, class_weights: torch.Tensor | None = None
) -> tuple[torch.Tensor, int]:
    """logits [B, K, T], targets [B, T] long -> (mean loss over counted frames, counted frame count)."""
    if logits.dim() != 3 or targets.shape != (logits.shape[0], logits.shape[2]):
        raise ContractError("loss", f"logits {list(logits.shape)} and targets {list(targets.shape)} do not align")
    k = logits.shape[1]
    counted_mask = targets != IGNORE_INDEX
    if bool(((targets < IGNORE_INDEX) | (targets >= k)).any()):
        raise ContractError("loss", f"targets must be {IGNORE_INDEX} or in 0..{k - 1}")
    counted = int(counted_mask.sum())
    if counted == 0:
        return logits.sum() * 0.0, 0
    per_frame = F.cross_entropy(logits, targets, weight=class_weights, ignore_index=IGNORE_INDEX, reduction="none")
    if class_weights is None:
        denom = torch.tensor(float(counted))
    else:
        denom = class_weights[targets[counted_mask]].sum()
    return per_frame.sum() / denom, counted
