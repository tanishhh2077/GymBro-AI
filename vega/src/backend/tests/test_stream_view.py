"""Tests for the chart and map stream: downsampling and hiding the ends of the route."""

import pytest

from app.stream_view import chart_stream, downsample_indexes, gps_visible


def test_short_streams_keep_every_point():
    assert downsample_indexes(5, 1000) == [0, 1, 2, 3, 4]
    assert downsample_indexes(0, 1000) == []


def test_long_streams_are_cut_to_the_limit_keeping_the_first_and_last_point():
    indexes = downsample_indexes(3001, 1000)

    assert len(indexes) == 1000
    assert (indexes[0], indexes[-1]) == (0, 3000)
    assert all(a < b for a, b in zip(indexes, indexes[1:], strict=False))


def test_gps_is_hidden_within_200_m_of_the_start_and_of_the_end():
    # Total 1,000 m: shown only strictly between 200 m and 800 m.
    distance = [0.0, 199.9, 200.0, 200.1, 500.0, 799.9, 800.0, 1000.0, None]

    assert gps_visible(distance, 1000.0) == [
        False,
        False,
        False,  # exactly 200 m is still within the first 200 m
        True,
        True,
        True,
        False,
        False,
        False,  # unknown distance: hidden
    ]


@pytest.mark.parametrize("total", [399.9, 400.0])
def test_a_session_of_400_m_or_less_shows_no_gps(total):
    distance = [total * k / 10 for k in range(11)]

    assert not any(gps_visible(distance, total))


def _walk(n, step_m=3.0):
    """n samples one second apart, moving north about ``step_m`` metres a second."""
    lat_step = step_m / 111_195.0  # metres per degree of latitude on the mean Earth
    return {
        "t": list(range(n)),
        "lat": [43.0 + lat_step * i for i in range(n)],
        "lon": [-89.4] * n,
        "hr": [100 + i % 50 for i in range(n)],
    }


def test_the_chart_stream_keeps_every_channel_aligned_and_adds_distance():
    samples = _walk(3001)  # 9 km

    stream = chart_stream(samples, None)

    assert set(stream) == {"t", "distance", "lat", "lon", "hr"}
    assert {len(values) for values in stream.values()} == {1000}
    # Each kept sample keeps its own heart rate: the hr of second t is 100 + t % 50.
    assert all(hr == 100 + t % 50 for t, hr in zip(stream["t"], stream["hr"], strict=True))
    assert stream["distance"][-1] == pytest.approx(9000.0, rel=1e-3)


def test_the_chart_stream_hides_the_ends_of_the_route():
    stream = chart_stream(_walk(3001), None)
    total = stream["distance"][-1]

    for d, lat, lon in zip(stream["distance"], stream["lat"], stream["lon"], strict=True):
        hidden = d <= 200 or d >= total - 200
        assert (lat is None and lon is None) if hidden else (lat is not None and lon is not None)
    assert stream["lat"][0] is None and stream["lat"][-1] is None


def test_a_stream_without_distance_has_no_gps_and_no_distance_channel():
    samples = {"t": [0, 1, 2], "hr": [90, 91, 92]}

    assert chart_stream(samples, None) == {"t": [0, 1, 2], "hr": [90, 91, 92]}
