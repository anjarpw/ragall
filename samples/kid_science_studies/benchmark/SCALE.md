# How the SQLite searches scale

Written by `scale.mts`: do not edit. Made-up anchors, each with a random vector of 384 numbers and about 60 different words.
Milliseconds, median of 7, each for the best 10. Measured on Intel(R) Xeon(R) Processor @ 2.10GHz, Node v22.24.0.

| Anchors | `vector` | `bm25`, a word in 1 of 1000 | `bm25`, a word in half of them | `bm25_keywords` | `metadata`, 1 in 100 | Memory of the common word, MB |
| --- | --- | --- | --- | --- | --- | --- |
| 1,000 | 4.8 | 15 | 49 | 14 | 0.5 | 4 |
| 10,000 | 46 | 194 | 826 | 35 | 3.6 | 34 |
| 50,000 | 269 | 1141 | 5474 | 149 | 20 | 166 |

What this shows, and what to do about it, is in [README.md](README.md#scaling-limits).
