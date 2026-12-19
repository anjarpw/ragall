-- The tables of the SQLite repositories: README.md explains them. Run by schema.ts, which
-- replaces {{dimensions}} with the size of the vectors.
-- Every statement can be run again: nothing that already exists is changed.


-- One row per anchor. The source text is not stored here: it is loaded through ExternalSourceRepo.
CREATE TABLE IF NOT EXISTS anchors (
    id              TEXT NOT NULL PRIMARY KEY,
    source_type_key TEXT NOT NULL,
    source_key      TEXT NOT NULL,
    source_hash     TEXT NOT NULL,
    enriched_source TEXT,
    UNIQUE (source_type_key, source_key)
) STRICT;


-- A vector is its numbers as 4-byte floats, one after the other.
-- The constraint names are what SQLite's error messages show.
CREATE TABLE IF NOT EXISTS vector_anchors (
    anchor_id TEXT NOT NULL PRIMARY KEY REFERENCES anchors (id) ON DELETE CASCADE,
    vector    BLOB NOT NULL
        CONSTRAINT "a vector must have {{dimensions}} dimensions" CHECK (length(vector) = 4 * {{dimensions}})
) STRICT;


-- keyword first: a search starts from the keyword
CREATE TABLE IF NOT EXISTS bm25_anchors (
    anchor_id TEXT    NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
    keyword   TEXT    NOT NULL,
    count     INTEGER NOT NULL CHECK (count > 0),
    PRIMARY KEY (keyword, anchor_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS bm25_anchors_anchor_id ON bm25_anchors (anchor_id);


-- key and value first: a search starts from them, or from the key alone
CREATE TABLE IF NOT EXISTS metadata_anchors (
    anchor_id TEXT NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
    key       TEXT NOT NULL,
    value     TEXT NOT NULL,
    PRIMARY KEY (key, value, anchor_id)
) STRICT, WITHOUT ROWID;
CREATE INDEX IF NOT EXISTS metadata_anchors_anchor_id ON metadata_anchors (anchor_id);


-- one-way: from_anchor_id points to to_anchor_id. A pair may have several connections, one per tag
CREATE TABLE IF NOT EXISTS graph_vertex_anchors (
    vertex_id          TEXT NOT NULL PRIMARY KEY,
    from_anchor_id     TEXT NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
    to_anchor_id       TEXT NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
    tag                TEXT NOT NULL,
    weight             REAL NOT NULL
        CONSTRAINT "a weight must be from -1 to 1" CHECK (weight BETWEEN -1 AND 1),
    description        TEXT NOT NULL,
    description_vector BLOB NOT NULL
        CONSTRAINT "a vector must have {{dimensions}} dimensions" CHECK (length(description_vector) = 4 * {{dimensions}}),
    UNIQUE (from_anchor_id, to_anchor_id, tag)
) STRICT;
CREATE INDEX IF NOT EXISTS graph_vertex_anchors_to_anchor_id ON graph_vertex_anchors (to_anchor_id);
CREATE INDEX IF NOT EXISTS graph_vertex_anchors_tag ON graph_vertex_anchors (tag);
