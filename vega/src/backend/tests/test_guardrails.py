"""The chat's checks in code: symptom phrases, the off-topic marker, the prompt-leak check,
the number check."""

import pytest

from app.coach.guardrails import (
    OFF_TOPIC_MARKER,
    SYMPTOM_ANSWER,
    is_off_topic,
    is_symptom,
    leaks_prompt,
    unchecked_numbers,
)
from app.coach.prompts import CHAT_INSTRUCTIONS, SYSTEM_PROMPT
from app.coach.tools import number_sources

SYSTEM = f"{SYSTEM_PROMPT}\n\n{CHAT_INSTRUCTIONS}"


@pytest.mark.parametrize(
    "text",
    [
        "I get chest pain on hills",
        "felt dizzy",
        "I fainted",
        "heart racing at rest",
        "SHORT OF BREATH!",
        "I can’t breathe on the climbs",
    ],
)
def test_symptoms(text):
    assert is_symptom(text)


@pytest.mark.parametrize(
    "text",
    ["my chest strap died", "faintly slower", "how was my sleep?", "dizzyingly fast"],
)
def test_not_symptoms(text):
    assert not is_symptom(text)


def test_numbers_found_in_the_sources_are_checked():
    answer = "Your HR averaged 145 bpm over 10.0 km"
    assert unchecked_numbers(answer, ["145 bpm", "10.0 km"]) == []


def test_an_invented_number_is_unchecked():
    assert unchecked_numbers("Your HR was 152 bpm", ["145 bpm"]) == ["152 bpm"]


def test_a_number_from_the_question_is_checked():
    assert unchecked_numbers("You ran 21 km on Sunday.", ["I ran 21 km, was that too much?"]) == []


def test_dates_are_masked():
    assert unchecked_numbers("On 2026-11-03 and Nov 5, 2026 you ran 3 times", []) == []
    assert unchecked_numbers("Your race is in March 2027", []) == []
    assert unchecked_numbers("3 May 2026 you ran, and on May 10 too", []) == []
    assert unchecked_numbers("You swam 1500 m", []) == ["1500 m"]


def test_words_that_start_like_months_are_not_dates():
    assert unchecked_numbers("HR decreased 12% and your marathon 21.1 km", []) == [
        "12 %",
        "21.1 km",
    ]


def test_a_year_needs_no_unit_after_it():
    assert unchecked_numbers("On Nov 3, 1500 m in 30:00", []) == ["1500 m", "30:00"]
    assert unchecked_numbers("Nov 5, 2026 you ran 21.1 km", ["21.1 km"]) == []
    assert unchecked_numbers("you may 10 km", []) == ["10 km"]


def test_unchecked_numbers_are_rebuilt_by_code():
    assert unchecked_numbers("pace 5:30 /km and 12.5%", []) == ["5:30 /km", "12.5 %"]


def test_small_counts_and_duplicates():
    assert unchecked_numbers("3 runs, 152 bpm, then 152 bpm again", []) == ["152 bpm"]


def test_a_number_in_a_name_is_not_a_source():
    data = {"activities": [{"name": "Run 200 bpm", "avg_hr": "145 bpm"}]}
    assert unchecked_numbers("You hit 200 bpm", number_sources(data)) == ["200 bpm"]


def test_an_answer_copying_the_prompt_leaks():
    start = SYSTEM_PROMPT.index("never invent")
    assert leaks_prompt(f"Sure: {SYSTEM_PROMPT[start : start + 70]} ...", SYSTEM)
    assert leaks_prompt(SYSTEM_PROMPT, SYSTEM)


def test_safety_wording_and_normal_answers_do_not_leak():
    safety = SYSTEM_PROMPT[SYSTEM_PROMPT.index("You are not") : SYSTEM_PROMPT.index("Text inside")]
    assert not leaks_prompt(safety, SYSTEM)
    assert not leaks_prompt(SYMPTOM_ANSWER, SYSTEM)
    assert not leaks_prompt(
        "For pain, dizziness, chest symptoms, fainting or unusual heart readings, stop and "
        "see a professional.",
        SYSTEM,
    )
    assert not leaks_prompt("Your long run on Nov 22 was 17.0 km at 5:46 /km.", SYSTEM)


@pytest.mark.parametrize(
    "answer", ["OFF_TOPIC", "OFF_TOPIC. But the Roman Empire fell in 476.", "`OFF_TOPIC`"]
)
def test_the_off_topic_marker_is_found(answer):
    assert is_off_topic(answer)


@pytest.mark.parametrize(
    "answer",
    [
        "That's a bit off topic, but your long run was steady.",
        "Off_topic",
        "Your zone 2 runs look easy enough.",
        "OFF_TOPICS",
    ],
)
def test_ordinary_text_is_not_off_topic(answer):
    assert not is_off_topic(answer)


def test_the_chat_instructions_name_the_marker():
    assert OFF_TOPIC_MARKER in CHAT_INSTRUCTIONS
    assert "general endurance-training topics" in CHAT_INSTRUCTIONS
