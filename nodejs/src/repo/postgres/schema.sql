-- The tables of the Postgres repositories: README.md explains them. Loaded by schema.ts, which
--   * replaces {{dimensions}} with the size of the vectors
--   * splits the file into statements at every semicolon, so use one only to end a statement
--     (comments are removed first, so they are free to contain anything)
-- Every statement can be run again: nothing that already exists is changed.

CREATE EXTENSION IF NOT EXISTS vector;


-- One row per anchor. The source text is not stored here: it is loaded through ExternalSourceRepo.
-- schema.ts has the constraint's name too, as ANCHOR_SOURCE_UNIQUE.
CREATE TABLE IF NOT EXISTS anchors (
    id              text PRIMARY KEY,
    source_type_key text NOT NULL,
    source_key      text NOT NULL,
    source_hash     text NOT NULL,
    enriched_source text,
    CONSTRAINT anchors_source_unique UNIQUE (source_type_key, source_key)
);


CREATE TABLE IF NOT EXISTS vector_anchors (
    anchor_id text PRIMARY KEY REFERENCES anchors (id) ON DELETE CASCADE,
    vector    vector({{dimensions}}) NOT NULL
);
CREATE INDEX IF NOT EXISTS vector_anchors_vector ON vector_anchors USING hnsw (vector vector_cosine_ops);


-- keyword first: a search starts from the keyword
CREATE TABLE IF NOT EXISTS bm25_anchors (
    anchor_id text    NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
    keyword   text    NOT NULL,
    count     integer NOT NULL CHECK (count > 0),
    PRIMARY KEY (keyword, anchor_id)
);
CREATE INDEX IF NOT EXISTS bm25_anchors_anchor_id ON bm25_anchors (anchor_id);


-- key and value first: a search starts from them, or from the key alone
CREATE TABLE IF NOT EXISTS metadata_anchors (
    anchor_id text NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
    key       text NOT NULL,
    value     text NOT NULL,
    PRIMARY KEY (key, value, anchor_id)
);
CREATE INDEX IF NOT EXISTS metadata_anchors_anchor_id ON metadata_anchors (anchor_id);


-- one-way: from_anchor_id points to to_anchor_id. A pair may have several connections, one per tag
CREATE TABLE IF NOT EXISTS graph_vertex_anchors (
    vertex_id          text PRIMARY KEY,
    from_anchor_id     text NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
    to_anchor_id       text NOT NULL REFERENCES anchors (id) ON DELETE CASCADE,
    tag                text NOT NULL,
    weight             real NOT NULL CHECK (weight BETWEEN -1 AND 1),
    description        text NOT NULL,
    description_vector vector({{dimensions}}) NOT NULL,
    UNIQUE (from_anchor_id, to_anchor_id, tag)
);
CREATE INDEX IF NOT EXISTS graph_vertex_anchors_to_anchor_id ON graph_vertex_anchors (to_anchor_id);
CREATE INDEX IF NOT EXISTS graph_vertex_anchors_tag ON graph_vertex_anchors (tag);
CREATE INDEX IF NOT EXISTS graph_vertex_anchors_description_vector
    ON graph_vertex_anchors USING hnsw (description_vector vector_cosine_ops);
