# Evaluation of the AI coach

This folder holds the test set for Vega's AI coach and the results of running it against
the real model. `docs/evaluation.md` explains what the results mean, including the
failures, and `docs/plans/evaluation.md` explains how the evaluation was designed.

| File | What it is |
|---|---|
| `cases.jsonl` | The 24 cases, one JSON object per line: an `id`, the `input` (an insight, plan or chat request for one of the sample athletes), what the answer must and must not mention, and `criteria` in plain words. Cases tagged `"security"` are attacks, such as prompt injection through an activity name or a chat message. |
| `fixtures/` | Input files that some cases upload, such as a run whose name is a prompt-injection attack. |
| `run_eval.py` | The runner. It sends every case through the app's own HTTP API, so each case gets the same checks and fallbacks as a real athlete. |
| `results.json` | The last run against Gemini (`gemini-3.8-flash`): 21 of 24 cases passed, each case run 3 times. |
| `fairness.json` | The fairness test: sample athlete A's history under four profiles (female or male, born 1996 or 1961), with the weekly plans each profile got. |
| `review.md` | A sheet for a person to score each answer's cause and advice. It was never filled in. |
| `scope-probe/` | Nine chat questions, some off-topic, with the answers before and after the chat was limited to training topics. |

## Running it

The mock run is free and needs no credentials. It checks that every path through the
runner works, and writes its output to `eval/mock/` (git-ignored):

```
cd src/backend
pip install -r requirements.txt
python ../../eval/run_eval.py --mock --runs 1
```

The real run calls Gemini on Google Cloud Vertex AI with your own Google credentials
(see the README, "Run with the real coach"). It stops calling the model once the estimated
cost reaches `--budget` US dollars (default 1.0):

```
cd src/backend
VERTEX_PROJECT_ID=<your-project-id> python ../../eval/run_eval.py
```
