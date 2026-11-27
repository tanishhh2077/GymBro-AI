import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.evaluation.grouped_cv import assign_folds, choose_variant, prefix_group


def test_prefix_group_uses_text_before_the_last_underscore():
    assert prefix_group("stu10_12") == "stu10"
    assert prefix_group("train_951_3") == "train_951"
    assert prefix_group("solo") == "solo"


def test_folds_keep_each_group_together_and_balance_sizes():
    ids = [f"a_{i}" for i in range(6)] + [f"b_{i}" for i in range(4)] + [f"c_{i}" for i in range(3)] + ["d_0", "d_1"]
    folds = assign_folds(ids, 3, prefix_group)
    assert set(folds) == set(ids)
    for group in "abcd":
        assert len({folds[i] for i in ids if i.startswith(group + "_")}) == 1
    sizes = sorted(sum(1 for f in folds.values() if f == k) for k in range(3))
    assert sizes == [4, 5, 6]


def test_folds_do_not_depend_on_input_order():
    ids = [f"g{i % 7}_{i}" for i in range(40)]
    assert assign_folds(ids, 5, prefix_group) == assign_folds(list(reversed(ids)), 5, prefix_group)


def test_folds_refuse_more_folds_than_groups():
    with pytest.raises(ContractError):
        assign_folds(["a_1", "a_2", "b_1"], 3, prefix_group)


def test_choose_variant_maximises_the_score_then_breaks_ties():
    # (within one, NCE) per variant; higher within-one wins, then lower NCE, then distance to the default.
    scores = {"v2": (0.50, 0.30), "x": (0.60, 0.40), "y": (0.60, 0.20), "z": (0.60, 0.20)}
    distance = {"v2": 0.0, "x": 0.1, "y": 0.3, "z": 0.2}
    assert choose_variant(scores, distance) == "z"


def test_choose_variant_treats_missing_nce_as_worst():
    assert choose_variant({"v2": (0.5, None), "x": (0.5, 0.9)}, {"v2": 0.0, "x": 0.1}) == "x"
