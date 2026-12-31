# Can the model write the pipeline?

Written by `compose.mts`: do not edit. The pipeline: tags, keywords and meaning side by side in a `merge`, then a `rerank`. With
a vector search for each thing that is asked, and a filter first if the question has a limit. The pipes are in `results/compose.json`.

## Taught: the server's instructions

qwen3:4b-instruct, 65 seconds per question.

| | |
| --- | --- |
| Valid at the first try | 7 of 9 |
| **Valid at once, and the whole pipeline** | **7 of 9** |
| Finds every expected lesson | 9 of 9 |

| Question | Result |
| --- | --- |
| What do mushrooms eat? | right |
| Why does Mars look red? | right |
| How are mountains made? | first try failed: invalid params for "merge": merger: Invalid input: expected object, received undefined |
| What makes the wind blow, and why is the Sun so hot? | first try failed: invalid params for "metadata": metadataTuples.1: Invalid input: expected object, received string; metadataTuples.2: Invalid input: expected object, received string; metadataTuples.3: Invalid input: expected object, received string; 1 vector searches for 2 questions; a wrong basedOn |
| How do frogs grow up, and how do plants live in the desert? | right |
| Why does Mars look red, and how are mountains made? | right |
| Using only lessons for grades 4-6: what is gravity? | right |
| From the Symbiosis topic only: how do parasites live? | right |
| From the Food Chain topic only: how do predators catch their food? | right |
