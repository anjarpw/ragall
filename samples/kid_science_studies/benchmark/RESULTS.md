# Benchmark results

Written by `run.mts`: do not edit. What each setup is, and how to run it, is in [README.md](README.md).

46 questions over 129 lessons: 10 simple, 10 paraphrase, 10 several, 8 limited, 8 no answer.

## Finding the lessons

MRR@10: 1 when an expected lesson is always first, 0.5 when it is always second. Recall@5: the share of the expected
lessons that are in the first 5. "No answer" questions are not in this table.

| Setup | MRR@10 | Recall@5 | MRR simple | MRR paraphrase | MRR several | MRR limited | Recall simple | Recall paraphrase | Recall several | Recall limited |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Fixed: vector | 0.84 | 0.93 | 0.78 | 0.80 | 0.95 | 0.81 | 0.80 | 1.00 | 0.95 | 1.00 |
| Fixed: bm25 | 0.77 | 0.86 | 1.00 | 0.63 | 0.71 | 0.73 | 1.00 | 0.70 | 0.85 | 0.88 |
| Fixed: hybrid | 0.83 | 0.92 | 0.88 | 0.70 | 0.95 | 0.78 | 1.00 | 0.80 | 0.90 | 1.00 |
| Fixed: hybrid + rerank | 0.80 | 0.95 | 0.92 | 0.75 | 0.80 | 0.72 | 0.90 | 1.00 | 0.90 | 1.00 |
| Agent, fixed hybrid tool | 0.78 | 0.83 | 0.80 | 0.61 | 0.75 | 1.00 | 0.80 | 0.80 | 0.75 | 1.00 |
| Agent, composes the pipe | 0.84 | 0.87 | 0.80 | 0.68 | 0.90 | 1.00 | 0.80 | 0.80 | 0.90 | 1.00 |

## The agent

| Agent | Model | Runs | Searched at all | First search valid | First search loads its text itself | Searches per question | Refuses a question without an answer | Refuses a question that has one | Seconds per question | of which the model | of which retrieval |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| Fixed hybrid tool | qwen3:4b-instruct | 46 | 83% | 83% | 83% | 0.83 | 100% | 8% | 7 | 3.3 | 3.5 |
| Composes the pipe | qwen3:4b-instruct | 46 | 93% | 74% | 52% | 1.17 | 100% | 5% | 24 | 21.2 | 3.0 |

## The cutoff of the reranker

What stays of the 20 lessons that the reranker is given for each question, when those with a lower raw score are
dropped. The model calls a score of 0 "as likely relevant as not": on these lessons that is far too strict.


| Lowest score | Expected lessons kept | Other lessons kept, per question | "No answer" questions left empty |
| --- | --- | --- | --- |
| -12 | 100% | 18.7 | 0% |
| -10 | 96% | 8.8 | 50% |
| -9 | 96% | 5.7 | 100% |
| -8 | 94% | 4.0 | 100% |
| -7 | 92% | 2.7 | 100% |
| -6 | 85% | 1.8 | 100% |
| -5 | 79% | 1.3 | 100% |
| -4 | 73% | 0.8 | 100% |
| -2 | 54% | 0.4 | 100% |
| 0 | 35% | 0.1 | 100% |
| 2 | 25% | 0.1 | 100% |
| 4 | 13% | 0.0 | 100% |

The highest one that keeps at least 95% of the expected lessons was chosen on half of the questions: **-8**.
It is `NEUTRAL_SCORE` in `retrieval.mts`, so there a `minRank` of 0 cuts at this score.

| Questions | Expected lessons kept | Other lessons kept, per question | "No answer" questions left empty |
| --- | --- | --- | --- |
| It was chosen on | 96% | 4.4 | 100% |
| It was checked on | 92% | 3.6 | 100% |

## Time without an LLM

Milliseconds per search, median, with the models loaded.

| Search | Median |
| --- | --- |
| vector | 4 |
| bm25 | 26 |
| hybrid | 32 |
| hybrid + rerank | 1867 |
