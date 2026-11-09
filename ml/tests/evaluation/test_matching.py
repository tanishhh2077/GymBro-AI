"""One-to-one event matching under a time tolerance.

Expected matches are worked out by hand in each test's comments. Times are
chosen as exact binary fractions (0.125, 0.375, 0.5 ...) so the inclusive
tolerance boundary is tested without floating-point rounding luck.
"""
import math

import pytest

from gymbro_ml.contracts import ContractError
from gymbro_ml.evaluation.matching import EventMatch, match_events


def test_exact_matches_pair_in_order():
    m = match_events([1.0, 2.0, 3.0], [1.0, 2.0, 3.0], 0.25)
    assert m.pairs == ((0, 0, 0.0), (1, 1, 0.0), (2, 2, 0.0))
    assert m.unmatched_reference == ()
    assert m.unmatched_predicted == ()


def test_tolerance_is_inclusive_and_error_is_predicted_minus_reference():
    # |1.5 - 1.0| = 0.5 equals the tolerance, so it matches; the error is
    # predicted - reference = +0.5. 3.0 is 0.5 early -> -0.5.
    m = match_events([1.0, 3.5], [1.5, 3.0], 0.5)
    assert m.pairs == ((0, 0, 0.5), (1, 1, -0.5))


def test_just_outside_tolerance_does_not_match():
    m = match_events([1.0], [1.5], 0.4375)
    assert m.pairs == ()
    assert m.unmatched_reference == (0,)
    assert m.unmatched_predicted == (0,)


def test_beats_nearest_neighbour_greedy_on_match_count():
    # Reference A=1.0, B=1.5; predicted P=1.375, Q=2.0; tolerance 0.5.
    # Candidate pairs: B-P 0.125, A-P 0.375, B-Q 0.5 (inclusive), A-Q 1.0 (out).
    # Globally-nearest greedy takes B-P first; A can then only reach Q, which
    # is out of tolerance, so greedy finds 1 match. The optimum pairs A-P and
    # B-Q: 2 matches, total error 0.875.
    m = match_events([1.0, 1.5], [1.375, 2.0], 0.5)
    assert m.pairs == ((0, 0, 0.375), (1, 1, 0.5))
    assert m.unmatched_reference == ()
    assert m.unmatched_predicted == ()


def test_minimizes_total_error_among_maximum_matchings():
    # Reference 0.0 and 1.0; predicted 0.5, 0.75, 2.0; tolerance 1.0.
    # Two-match options: {0-0.5, 1-0.75} total 0.75; {0-0.5, 1-2.0} total 1.5;
    # {0-0.75, 1-2.0} total 1.75. The first is optimal; 2.0 stays unmatched.
    m = match_events([0.0, 1.0], [0.5, 0.75, 2.0], 1.0)
    assert m.pairs == ((0, 0, 0.5), (1, 1, -0.25))
    assert m.unmatched_predicted == (2,)


def test_duplicate_predictions_near_one_reference_match_once():
    # Three predictions within tolerance of one reference event: only the
    # closest (1.0625, error 0.0625) may claim it; the others are extra.
    m = match_events([1.0], [0.875, 1.0625, 1.25], 0.5)
    assert m.pairs == ((0, 1, 0.0625),)
    assert m.unmatched_predicted == (0, 2)


def test_equal_error_tie_goes_to_earliest_predicted_event():
    # 0.5 and 1.5 are both 0.5 from 1.0; the documented tie rule picks the
    # earlier predicted event, every time.
    for _ in range(3):
        m = match_events([1.0], [0.5, 1.5], 0.5)
        assert m.pairs == ((0, 0, -0.5),)
        assert m.unmatched_predicted == (1,)


def test_unsorted_inputs_keep_original_indices():
    # Same events as the greedy case, shuffled. Indices refer to input order.
    m = match_events([1.5, 1.0], [2.0, 1.375], 0.5)
    assert sorted(m.pairs) == [(0, 0, 0.5), (1, 1, 0.375)]


def test_empty_inputs():
    assert match_events([], [], 0.1) == EventMatch((), (), ())
    m = match_events([1.0, 2.0], [], 0.1)
    assert m.unmatched_reference == (0, 1)
    m = match_events([], [1.0], 0.1)
    assert m.unmatched_predicted == (0,)


def test_zero_tolerance_requires_exact_equality():
    m = match_events([1.0, 2.0], [1.0, 2.0625], 0.0)
    assert m.pairs == ((0, 0, 0.0),)


@pytest.mark.parametrize("bad", [math.nan, math.inf, -math.inf, None, "1.0", True])
def test_rejects_non_finite_or_non_numeric_times(bad):
    with pytest.raises(ContractError):
        match_events([1.0, bad], [1.0], 0.5)
    with pytest.raises(ContractError):
        match_events([1.0], [bad], 0.5)


@pytest.mark.parametrize("bad", [-0.1, math.nan, math.inf, None])
def test_rejects_negative_or_non_finite_tolerance(bad):
    with pytest.raises(ContractError):
        match_events([1.0], [1.0], bad)


def test_matching_is_optimal_against_brute_force():
    # Exhaustive check on small deterministic pseudo-random cases: the DP must
    # find as many matches as brute force and the same minimal total error.
    import itertools
    import random

    rng = random.Random(7)
    for _ in range(300):
        ref = [round(rng.uniform(0, 5), 2) for _ in range(rng.randint(0, 4))]
        pred = [round(rng.uniform(0, 5), 2) for _ in range(rng.randint(0, 4))]
        tol = round(rng.uniform(0, 1.5), 2)
        best = (0, 0.0)
        for k in range(min(len(ref), len(pred)), 0, -1):
            found = None
            for rs in itertools.combinations(range(len(ref)), k):
                for ps in itertools.permutations(range(len(pred)), k):
                    errs = [abs(pred[p] - ref[r]) for r, p in zip(rs, ps)]
                    if all(e <= tol for e in errs):
                        total = sum(errs)
                        if found is None or total < found:
                            found = total
            if found is not None:
                best = (k, found)
                break
        m = match_events(ref, pred, tol)
        assert len(m.pairs) == best[0], (ref, pred, tol)
        assert sum(abs(e) for _, _, e in m.pairs) == pytest.approx(best[1]), (ref, pred, tol)
        matched_r = {r for r, _, _ in m.pairs}
        matched_p = {p for _, p, _ in m.pairs}
        assert len(matched_r) == len(m.pairs) and len(matched_p) == len(m.pairs)
        assert set(m.unmatched_reference) == set(range(len(ref))) - matched_r
        assert set(m.unmatched_predicted) == set(range(len(pred))) - matched_p
