# Ingestion and seeding

Getting content into the store, in two stages:

1. **Ingestion** finds the files, loads them and cuts them into pieces. The code is in [`../source/`](../source/) and [`source.ts`](source.ts). It talks to no database or model.
2. **Seeding** ([`seeding/`](seeding/)) stores each piece as an anchor and builds the indexes that retrieval searches. This is where the repositories and the embedder come in.

The two meet at one interface, `SourceOf<T>`.

```mermaid
flowchart LR
    Dir[("folder")] --> Explorer["recursiveFileExplorer"]
    Explorer --> Chunker["chunker"]
    Chunker --> Item["SourceOf&lt;T&gt;<br/>key + text + ref"]
    Chunker -.->|optional| Saver["fileSaver"]
    Saver --> Out[("chunk files")]

    subgraph Seeding["seeding/"]
        Rag["RagInitialStoreManager"]
        Anchor["AnchorStoreManager"]
        Idx["IndexStoreManagers<br/>bm25 · vector · metadata"]
        Rag --> Anchor
        Rag --> Idx
    end

    Item --> Rag
    Anchor --> SourceDb[("source anchors")]
    Idx --> IdxDb[("index tables")]
```

## What is in this folder, and next to it

This folder holds `source.ts` and the [`seeding/`](seeding/) subfolder. The explorer, chunker and saver are in [`../source/`](../source/).

| File | Exports | Does |
| --- | --- | --- |
| [`seeding/`](seeding/) | `AnchorStoreManager`, `BM25StoreManager`, `VectorStoreManager`, `MetadataStoreManager`, `RagInitialStoreManager`, `ContentEnricher` | Stores each `SourceOf<T>` as an anchor and builds its indexes |
| [`source.ts`](source.ts) | `SourceOf<T>` | The shape of one loaded item, ready to be indexed |
| [`fileExplorer.ts`](../source/fileExplorer.ts) | `recursiveFileExplorer`, `FileData` | Walks a folder and yields every matching file |
| [`chunker.ts`](../source/chunker.ts) | `chunker`, `RawChunkData` | Splits a Markdown or text file into chunks |
| [`fileSaver.ts`](../source/fileSaver.ts) | `fileSaver` | Writes chunks to files, one per chunk |

### `source.ts`

```ts
interface SourceOf<T> {
    getKey(): SourceKey; // where the item is filed: { sourceTypeKey, sourceKey }
    getSource(): string; // its text
    getRef(): T;         // whatever the producer wants to carry along
}
```

This is what ingestion and seeding agree on. Anything that can produce a `SourceOf<T>` can be seeded, whether or not it came from a file.

[`SourceKey`](../models/source.ts) identifies the item: `sourceTypeKey` is the kind or collection (such as `"DIR/medical_record"`), `sourceKey` is the item within it (such as `"cardiology/a.md"`).

### `fileExplorer.ts`

```ts
recursiveFileExplorer(rootDir, pattern, toKey): AsyncGenerator<SourceOf<FileData>>
```

- `pattern` is tested against the file **name**, not the path.
- `toKey` turns a `FileData` (`{ filePath }`, which is `rootDir` joined with the path below it) into a `SourceKey`. You decide how files are filed.
- Subfolders are included. Files come in name order, so runs are repeatable. Symbolic links are not followed.
- Each file is read as UTF-8 (byte order mark removed) just before it is yielded. `getSource()` is the whole file, `getRef()` is its `FileData`.

### `chunker.ts`

```ts
chunker(filePath, chunkSize): AsyncGenerator<RawChunkData>
// RawChunkData = { index, source, page? }
```

- `chunkSize` is the most characters a chunk may have. It must be an integer of at least 2.
- Cuts at Markdown headings first, then between paragraphs. A paragraph is cut only when it is too long by itself: at a space or line break if there is one, otherwise in the middle of a word.
- Headings in a row stay with the text below them. A `#` line inside a code fence is not a heading.
- Line endings are normalized, surrounding blank space is trimmed and empty chunks are skipped.
- `index` counts from 0 in document order. `page` is meant for paged formats and is not set for text files.
- The file is read as a stream.

### `fileSaver.ts`

```ts
fileSaver(outDir, chunks, nameOf): Promise<string[]> // the absolute paths written
```

Optional: use it to look at what the chunker produced, or to keep the chunks as files. Seeding does not need it, and nothing else in `src/` calls it.

- `nameOf` gives each chunk its file name relative to `outDir`. Missing folders are created.
- Existing files are overwritten, so keeping names unique across runs is up to `nameOf`.
- It throws if a name points outside `outDir`, or if two chunks in one run get the same name. Chunks written before that stay on disk.

## Seeding

Seeding takes `SourceOf<T>` items and stores them. The classes that do it are called **store managers**.

### The store manager concept

A store manager sits between your items and one repository from [`contracts/`](../contracts/README.md). It owns the work of turning an item into what that repository stores, and the repository owns the database. So a manager knows what to extract from the text. It does not know SQL.

| Store manager | Writes to | What it stores |
| --- | --- | --- |
| `AnchorStoreManager` | `SourceAnchorRepo` | The anchor itself: its key, the original text and the optional enrichment |
| `BM25StoreManager` | `BM25AnchorRepo` | Keyword counts, for keyword search |
| `VectorStoreManager` | `VectorAnchorRepo` | The embedding of the text, for similarity search |
| `MetadataStoreManager` | `MetadataAnchorRepo` | Key and value pairs your function extracts, for filtering |

There are two kinds, and the difference is the point:

- **The anchor store manager comes first and is one of a kind.** The index repositories need the anchor to exist, so it is stored before anything else.
- **The index store managers all follow one interface** and are interchangeable:

```ts
interface IndexStoreManager {
    readonly name: string; // shown in failure reports
    index(anchorId: string, source: string, anchor: AnchorBase): Promise<void>;
    remove(anchorId: string): Promise<void>;
}
```

`index` extracts what its index needs from `source` and stores it under `anchorId`. `anchor` is the stored base anchor, for the fields every repository wants. To add a new kind of index, write a class with this interface and pass it in. Nothing else changes.

There is no graph store manager. Deciding which anchors relate is up to you, as [`contracts/`](../contracts/README.md) explains.

### `anchorStoreManager.ts`

```ts
new AnchorStoreManager<T>(sourceAnchorRepo, contentEnricher?, externalContextOf?)
anchorStoreManager.store(item): Promise<{ anchor, indexSource }>
anchorIdOf(sourceKey): string
```

- The anchor id is a SHA-256 hash of the source key, so the same key always gives the same id. **Storing an item again updates its anchor instead of duplicating it.**
- `store` enriches the text if there is a `ContentEnricher`, saves the anchor, reads it back, then returns the anchor with `indexSource`. That is the text the indexers read: the enrichment, a blank line, then the original, or only the original when there is no enricher.
- The saved anchor keeps the original text. The enrichment is stored next to it as `enrichedSource`.
- It throws if the repository refuses to store the item, or if the anchor cannot be read back.
- `externalContextOf(item)` supplies surrounding text, such as the whole document a chunk was cut from. Only the enricher sees it.

### `contentEnricher.ts`

```ts
type LLM = (prompt: string) => Promise<string>
new ContentEnricher(llm).enhance(text, externalContext?): Promise<string>
```

Optional. Asks an LLM for up to 3 sentences of context about a passage, so that searches can find it by what it is about, not only by the words it uses. It returns only the added context and never replaces the text. You supply the `LLM` function, so any model works. The passage and surrounding text are passed as data, with an instruction not to follow anything written in them.

### `indexStoreManagers.ts`

- **`BM25StoreManager(repo, config?)`** counts each keyword of the text. `tokenize` lowercases and splits into words and numbers, keeping codes such as `e-1234` or `v1.2` whole, with no stemming. `config` can replace the tokenizer and list stop words. **Queries must be tokenized the same way**, so use the exported `tokenize` when you search.
- **`VectorStoreManager(repo, embedder)`** embeds the text. **Use the same embedding model for seeding and searching**, or the distances mean nothing.
- **`MetadataStoreManager(repo, extract)`** calls your `extract(source, anchor)`, which may be async, and stores the `Metadata` it returns. It is the only manager with no default: what the metadata is, such as a file name or a folder, is yours to decide.

### `ragInitialStoreManager.ts`

```ts
new RagInitialStoreManager<T>(anchorStoreManager, indexers)
storeAll(items): Promise<StoreReport> // StoreReport = { stored: anchorId[], failed: StoreFailure[] }
```

The conductor. For each item, one at a time:

```mermaid
flowchart TD
    Item["item"] --> A["AnchorStoreManager.store"]
    A -->|fails| F1["report failure<br/>stage 'anchor'"]
    A -->|ok| P["every indexer.index, in parallel"]
    P -->|all ok| S["anchorId goes in stored"]
    P -->|some fail| F2["one failure per indexer<br/>stage = its name"]
```

- `items` can be an array or an async generator, so a large folder is streamed, not held in memory.
- **A failed item does not stop the run.** It is added to `failed` with its key, the stage and the error, and the next item goes on.
- If the anchor cannot be stored, the indexers are skipped for that item.
- If one indexer fails, the others still run. The item is then in `failed`, not `stored`, but nothing is rolled back: the anchor and the indexes that worked stay in the database. Run it again to fix the rest, since storing is idempotent.
- It does not handle trees or graphs.
- `remove` exists on every indexer, but nothing in seeding calls it yet. Deleting a source is for you to wire up.

## Putting it together

A trimmed version of [`seedMarkdownFolder.ts`](../samples/seeding/seedMarkdownFolder.ts), which seeds one item per chunk. First, ingestion yields the items:

```ts
async function* chunksOf(folder: string): AsyncGenerator<SourceOf<{ filePath: string; index: number }>> {
    const keyOf = ({ filePath }: FileData): SourceKey => ({
        sourceTypeKey: "markdown",
        sourceKey: relative(folder, filePath).replaceAll("\\", "/"),
    });

    for await (const file of recursiveFileExplorer(folder, /\.(md|markdown)$/i, keyOf)) {
        const { filePath } = file.getRef();
        const { sourceTypeKey, sourceKey } = file.getKey();

        for await (const { index, source } of chunker(filePath, 1000)) {
            yield {
                getKey: () => ({ sourceTypeKey, sourceKey: `${sourceKey}#${index}` }),
                getSource: () => source,
                getRef: () => ({ filePath, index }),
            };
        }
    }
}
```

Then seeding stores them. The anchor store manager goes first, and the indexers follow as a list:

```ts
const embedder = new TransformersEmbedder();

const manager = new RagInitialStoreManager<ChunkRef>(
    new AnchorStoreManager<ChunkRef>(sourceAnchorRepo), // add a ContentEnricher here to enrich
    [
        new BM25StoreManager(bm25Repo),
        new VectorStoreManager(vectorRepo, embedder),
        new MetadataStoreManager(metadataRepo, (_source, anchor) => ({ file: [anchor.sourceKey] })),
    ],
);

const report = await manager.storeAll(chunksOf(folder));
console.log(`stored ${report.stored.length}, failed ${report.failed.length}`);
```

Run the full sample with `npm run sample:seed -- <folder> [sourceStoreDir]`.

Note that the `#<index>` suffix ties a key to a chunk's position. After a file is edited, the same key can point at different text, and a file that got shorter leaves its last chunks behind.
