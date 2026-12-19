# Kid science studies

A sample for [ragall](../../README.md): 129 short science lessons for children, loaded into one SQLite file that you can
search by keywords, meaning, metadata, and the connections between lessons. No database server is needed.

The lessons cover 12 topics, from food chains to the solar system: see the [table of contents](source/README.md).

## Getting started

You need Node 22.13 or later, and [Ollama](https://ollama.com) running on this computer. From the root of the repository:

```sh
ollama pull llama3.2:3b
cd nodejs
npm install
npm run sample:kids
```

The first run is slow: the Ollama model writes a short context for each of the 129 lessons, and the embedding model
(`Xenova/all-MiniLM-L6-v2`) is downloaded, then runs locally. Nothing is stored until the end, so a run that is stopped
starts over. Later runs only write contexts for new and changed lessons. At the end it prints:

```
stored 129 lessons and 526 connections in .../ragall.db, removed 0 old lessons
```

Node also prints an `ExperimentalWarning` about SQLite, which you can ignore.

## What is here

| Path          | What it is                                          |
| ------------- | --------------------------------------------------- |
| `source/`     | The lessons, one Markdown file each                 |
| `lessons.mts` | Reads the lessons from `source/`                    |
| `enrich.mts`  | Writes a context for each lesson with Ollama        |
| `migrate.mts` | Loads the lessons into the database                 |
| `ragall.db`   | Generated: the database, with the search indexes    |

The database does not hold the lesson texts. It refers to the files in `source/`, and `LessonSourceRepo` in `lessons.mts`
reads them from there, without the front matter and the connected ideas. So a search needs `source/` too, and if you edit
a lesson without running the migration again, you get the new text with a warning that it has changed since it was indexed.

## How a lesson is stored

Each lesson is one anchor, not split into chunks, and is indexed in four ways:

| Index    | Made from                                                                     |
| -------- | ----------------------------------------------------------------------------- |
| Keywords | The words of the context and the lesson                                       |
| Vector   | The meaning of the context and the lesson                                     |
| Metadata | The front matter: `id`, `title`, `topic`, `level`, `tags`                     |
| Graph    | The "Connected ideas": one-way connections, all with the tag `connected idea` |

`level` is `grades 1-3`, `grades 4-6`, or `grades 7-9`.

### The context

Before a lesson is indexed, a local Ollama model writes up to 3 sentences about it, so that more searches find it. This
context is only stored in the database, in `anchors.enriched_source`, and a search returns it as `enrichedSource`. The
files in `source/` are never changed.

To use another model, set `OLLAMA_MODEL`, for example in PowerShell:

```powershell
$env:OLLAMA_MODEL = "granite4.1:3b"; npm run sample:kids
```

Lessons that already have a context keep it, even with another model. To write all of them again, delete `ragall.db` first.

## Searching

`npm run sample:retrieve` and `npm run sample:mcp` use Postgres, so they do not search this database. Use the SQLite
repositories instead. For example, save this as `search.mts` in this folder:

```ts
import { join } from "node:path"
import { TransformersEmbedder } from "../../nodejs/src/libraries/embedder/transformersEmbedder.js"
import { openSqlite } from "../../nodejs/src/repo/sqlite/db.js"
import { SqliteMetadataAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteMetadataAnchorRepo.js"
import { SqliteSourceAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteSourceAnchorRepo.js"
import { SqliteVectorAnchorRepo } from "../../nodejs/src/repo/sqlite/sqliteVectorAnchorRepo.js"
import { LessonSourceRepo } from "./lessons.mjs"

const db = openSqlite(join(import.meta.dirname, "ragall.db"))
const metadata = new SqliteMetadataAnchorRepo(db)
const vectors = new SqliteVectorAnchorRepo(db, new TransformersEmbedder()) // the same model as migrate.mts
const sources = new SqliteSourceAnchorRepo(db, new LessonSourceRepo())

// only the lessons for the youngest, then the 3 closest in meaning
const young = await metadata.listByKeyValues([{ key: "level", value: "grades 1-3" }], "AND")
const found = await vectors.list("why do birds fly away in winter?", 0, 3, "COMPUTE", young.map(lesson => lesson.anchorId))
for (const { anchorId, sourceKey } of found) {
    const lesson = await sources.get(anchorId)
    console.log(sourceKey, lesson.structure.source.slice(0, 80))
}
db.close()
```

Run it from `nodejs/`. The first result is `animal-birds.md`:

```sh
npx tsx ../samples/kid_science_studies/search.mts
```

To combine searches into a pipe, see the [retrieval steps](../../nodejs/src/retrieval/README.md) and the
[SQLite repositories](../../nodejs/src/repo/sqlite/README.md).

## Adding or changing a lesson

Edit the files in `source/`, then run `npm run sample:kids` again. Changed lessons are updated, and deleted ones are
removed from the database. If any lesson cannot be read or stored, the database stays as it was.

A lesson has three parts, in this order:

```markdown
---
id: animal-birds
title: Birds
topic: Animal and Plant Kingdom
level: grades 1-3
tags: [birds, feathers, eggs, flight, beaks]
links: [animal-adaptations, plant-flowers-seeds]
---

# Birds

The lesson itself.

## Connected ideas

- [Animal Adaptations](animal-adaptations.md): beaks and feet fit the food
- [Flowers, Pollination, and Seeds](plant-flowers-seeds.md): birds spread seeds
```

- "Connected ideas" must be the last section. Each line needs a link to another lesson in `source/` and a description.
- `links` is not imported, because "Connected ideas" says the same with a description.
- `source/README.md` is not imported either, so add new lessons to it by hand.
