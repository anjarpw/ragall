# Benchmark

Does letting an agent compose its search find better lessons than a fixed pipeline? This folder is made to answer that,
also when the answer is no. The numbers are in [RESULTS.md](RESULTS.md) and [SCALE.md](SCALE.md).

## What is compared

All of them use Ragall. What differs is who decides how to search.

| Setup | Who writes the pipe | What it gets |
| --- | --- | --- |
| Fixed: vector, bm25, hybrid, hybrid + rerank | the code | the question as it is |
| Agent, fixed hybrid tool | the code | what the agent writes into `search_lessons`: a question, and optionally a level and a topic |
| Agent, composes the pipe | the agent | everything: `pipe`, the guide, and the lookup tools |

**The last two are the fair comparison:** the same cutoff and number of lessons, the same model, the same lessons, the same number of turns. Only the tool differs. The
first ones show what is possible without an LLM.

## The questions

46 in [questions.mts](questions.mts), of five types: the lesson's own words, a child's words, several lessons needed, one
level or topic only, and no answer in the lessons. The expected lessons were chosen by reading the lessons before anything
was searched, and the tests check that they exist.

- **MRR@10** (mean reciprocal rank): how high the first expected lesson is. 1 is first, 0.5 is second.
- **Recall@5**: how many of the expected lessons are in the first 5. This is the one to look at for "several".
- **First search loads its text itself**: the share of the questions where the model ended its first pipe with a `rerank` or
  `source`. For the others Ragall added it, so what was found there is partly to its credit, not the model's.
- **Searched at all**: an agent that refuses without searching finds nothing, which counts against it when the lessons have the answer.
- The first run of the fixed agent was thrown away: its instructions did not say to search first, and it did not on 23 questions.
- For an agent, all of its searches count: their rankings are joined by reciprocal rank fusion. It is the same for both agents.
- The instructions of the server were improved before the first benchmark run, by watching the agent on one of its questions,
  m01, and then on the practice questions of [compose.mts](compose.mts), which are not in the benchmark. So m01 is a little
  easier for the agent that composes.

## Run it

From `nodejs/`, after `npm run sample:kids`:

```sh
npm run sample:kids:bench                                     # without an LLM: about 2 minutes

ollama pull qwen3:4b-instruct                                 # or set OLLAMA_AGENT_MODEL to another model with tools
npm run sample:kids:bench:fixed
npm run sample:kids:bench:compose                             # first: can the model write the pipe? See COMPOSE.md
npm run sample:kids:bench:composed
npm run sample:kids:bench:scale                               # how it slows down as it grows
```

The agent stops as soon as it has found lessons, because only those are measured. `--answers` lets it write its answer too, which
takes about twice as long. It gets at most 4 turns, so a wrong pipe can be corrected. The runs can be stopped at any time and continue where they were. The
model runs at temperature 0, so it mostly does the same thing every time: `--repeat 3` shows how much it varies. Every question, tool call and answer is kept in `results/`, so a
number can be traced to what the agent did. Use the same model for all.

The default model is small, to be fast. If it writes too many invalid pipes, that says as much about the model as about
composing: try a larger one, or `OLLAMA_THINK=true`, before you conclude anything. `--fresh` replaces the old results.

In PowerShell, write `npm.cmd` instead of `npm` in commands that have a ` -- `: otherwise the options after it are lost.

To save one readable transcript in `evidence/`:

```sh
npm run sample:kids:agent -- "why do some birds leave in winter, and what movement of the Earth causes winter?"
```

## What the fixed searches show

- **Hybrid is not better than vector search here.** With 129 short lessons on separate subjects, meaning is nearly enough. BM25
  is perfect on the lesson's own words and weakest on a child's words, as expected.
- **Reranking is not free quality.** It finds slightly more of the expected lessons in the first 5, but puts the best one first less
  often, and takes most of the time. What it does give is a score to cut at.
- **Questions with a limit** ("only from the Weather topic") are where a fixed search has no way to obey. An agent can filter
  first. Whether it does is what the agent runs measure.

## The cutoff of the reranker

A cross-encoder gives a raw score, and its authors' "as likely relevant as not" is 0. On these lessons that would drop about
two thirds of the right ones. The table in RESULTS.md shows every cutoff that was tried.

The one used is the highest that keeps at least 95% of the expected lessons on half of the questions, checked on the other
half. It is `NEUTRAL_SCORE` in [`retrieval.mts`](../retrieval.mts), given to the reranker as `neutralScore`, so that here
`minRank: 0` means "about the question". **It is only right for this model and these lessons.** Measure your own.

The 8 questions without an answer are far from the lessons' subjects. A question that is close to them but not answered is
harder to refuse, and is not tested here.

## Scaling limits

[SCALE.md](SCALE.md) measures the SQLite searches on up to 50,000 made-up anchors. All grow in proportion to the store.

| Limit | Why | What to do |
| --- | --- | --- |
| `bm25` is slow even for a rare word | It counts the whole keyword table for the average length on every search | Keep those totals up to date when storing. Not done yet |
| `bm25` is slowest for a common word | It loads every anchor that has the word, with all its keywords, and ranks them in Node | Leave stop words out when seeding (`stopWords`). Ranking inside the database is not done yet |
| `vector` compares every anchor | SQLite has no vector index | Use the Postgres repositories: they have an HNSW index |
| `rerank` is the slowest step per anchor | A model reads each one | Give it a short list: 20 here |
| `topK` has no maximum | An agent can ask for everything | Put a limit in front of an agent that you do not control |

The Postgres repositories use the same two approaches for `bm25`, so expect the same growth there. That was not measured.

**In short:** fine for thousands of anchors. For tens of thousands use Postgres, and expect `bm25` to be the first to hurt.
