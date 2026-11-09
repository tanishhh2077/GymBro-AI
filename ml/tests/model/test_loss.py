import math

import pytest

torch = pytest.importorskip("torch")

from gymbro_ml.contracts import IGNORE_INDEX, ContractError  # noqa: E402
from gymbro_ml.model.loss import class_weight_tensor, masked_cross_entropy  # noqa: E402


def test_hand_checked_mean_over_counted_frames():
    # Uniform logits over 3 classes: every counted frame costs ln 3.
    logits = torch.zeros(1, 3, 4)
    targets = torch.tensor([[0, IGNORE_INDEX, 2, IGNORE_INDEX]])
    loss, counted = masked_cross_entropy(logits, targets)
    assert counted == 2 and math.isclose(loss.item(), math.log(3), rel_tol=1e-6)


def test_ignored_and_padded_positions_do_not_change_loss():
    torch.manual_seed(0)
    logits = torch.randn(2, 3, 6)
    targets = torch.tensor([[0, 1, 2, IGNORE_INDEX, IGNORE_INDEX, IGNORE_INDEX], [2, 2, 1, 0, IGNORE_INDEX, 1]])
    base, _ = masked_cross_entropy(logits, targets)
    changed = logits.clone()
    changed[0, :, 3:] = 100.0 * torch.randn(3, 3)
    changed[1, :, 4] = -50.0
    assert torch.equal(masked_cross_entropy(changed, targets)[0], base)


def test_all_ignored_batch_returns_connected_zero_and_zero_count():
    logits = torch.randn(2, 3, 5, requires_grad=True)
    loss, counted = masked_cross_entropy(logits, torch.full((2, 5), IGNORE_INDEX))
    assert counted == 0 and loss.item() == 0.0 and loss.requires_grad
    loss.backward()
    assert torch.count_nonzero(logits.grad) == 0


def test_class_weights_give_weighted_mean():
    # Frame 0 is certain of class 0 (loss ~0); frame 1 is uniform (loss ln3).
    logits = torch.tensor([[[50.0, 0.0, 0.0], [0.0, 0.0, 0.0], [0.0, 0.0, 0.0]]])
    targets = torch.tensor([[0, 1, IGNORE_INDEX]])
    weights = class_weight_tensor([1.0, 3.0, 1.0], 3)
    loss, counted = masked_cross_entropy(logits, targets, weights)
    # Weighted mean (1*0 + 3*ln3) / (1 + 3); the unweighted mean would be ln3 / 2.
    assert counted == 2 and math.isclose(loss.item(), 0.75 * math.log(3), rel_tol=1e-6)
    with pytest.raises(ContractError, match="positive numbers"):
        class_weight_tensor([1.0, 0.0, 1.0], 3)


def test_rejects_misaligned_shapes_and_out_of_range_targets():
    with pytest.raises(ContractError, match="do not align"):
        masked_cross_entropy(torch.zeros(1, 3, 4), torch.zeros(1, 5, dtype=torch.long))
    with pytest.raises(ContractError, match="targets must be"):
        masked_cross_entropy(torch.zeros(1, 3, 2), torch.tensor([[0, 3]]))
