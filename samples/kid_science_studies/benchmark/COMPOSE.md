# Can the model write the pipeline?

Written by `compose.mts`: do not edit. The pipeline: tags, keywords and meaning side by side in a `merge`, then a `rerank`. With
a vector search for each thing that is asked, and a filter first if the question has a limit. The pipes are in `results/compose.json`.

## Taught: the server's instructions

qwen3:4b-instruct, 61 seconds per question.

| | |
| --- | --- |
| Valid at the first try | 5 of 9 |
| **Valid at once, and the whole pipeline** | **1 of 9** |
| Finds every expected lesson | 3 of 9 |

| Question | Result |
| --- | --- |
| What do mushrooms eat? | a filter that the question does not ask for; did not find fungi-kingdom |
| Why does Mars look red? | no rerank after the merge |
| How are mountains made? | first try failed: invalid params for "merge": pipes: needs at least two pipes; no valid pipe; did not find mountains-formation |
| What makes the wind blow, and why is the Sun so hot? | no rerank after the merge |
| How do frogs grow up, and how do plants live in the desert? | first try failed: invalid params for "merge": pipes.meaning2.0.params: Invalid input: expected record, received string; pipes.meaning2.0: Unrecognized keys: "basedOnPrevious", "topK"; merger: Invalid input: expected object, received undefined; a filter that the question does not ask for; did not fin |
| Why does Mars look red, and how are mountains made? | right |
| Using only lessons for grades 4-6: what is gravity? | no filter on level "grades 4-6"; did not find gravity-orbits |
| From the Symbiosis topic only: how do parasites live? | first try failed: invalid params for "merge": pipes: needs at least two pipes; no valid pipe; did not find symbiosis-parasitism |
| From the Food Chain topic only: how do predators catch their food? | first try failed: invalid params for "merge": pipes: needs at least two pipes; no valid pipe; did not find food-chain-predator-and-prey |
