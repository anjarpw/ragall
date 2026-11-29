import assert from "node:assert/strict"
import { describe, test } from "node:test"
import { isUniqueViolation, type Queryable } from "../../../src/repo/postgres/db.js"
import { ANCHOR_SOURCE_UNIQUE, createSchema, schemaStatements } from "../../../src/repo/postgres/schema.js"

describe("schemaStatements", () => {
    test("creates the extension first, then the tables", () => {
        const statements = schemaStatements({ dimensions: 384 })
        assert.equal(statements[0], "CREATE EXTENSION IF NOT EXISTS vector")
        assert.match(statements[1]!, /^CREATE TABLE IF NOT EXISTS anchors/)
    })

    test("can be run again: every statement only creates what is missing", () => {
        for (const statement of schemaStatements({ dimensions: 384 })) {
            assert.match(statement, /^CREATE (EXTENSION|TABLE|INDEX) IF NOT EXISTS /, statement)
        }
    })

    test("makes (source_type_key, source_key) unique under a known name", () => {
        assert.match(schemaStatements({ dimensions: 8 })[1]!, new RegExp(`CONSTRAINT ${ANCHOR_SOURCE_UNIQUE} UNIQUE \\(source_type_key, source_key\\)`))
    })

    test("uses the given dimensions for both vector columns", () => {
        const sql = schemaStatements({ dimensions: 768 }).join("\n")
        assert.equal(sql.match(/vector\(768\)/g)?.length, 2)
    })

    test("rejects dimensions that are not a positive integer", () => {
        for (const dimensions of [0, -1, 1.5]) {
            assert.throws(() => schemaStatements({ dimensions }), /dimensions must be a positive integer/)
        }
    })
})

describe("createSchema", () => {
    test("runs every statement, in order", async () => {
        const sent: string[] = []
        const db = { query: async (text: string) => { sent.push(text); return { rows: [] } } } as unknown as Queryable
        await createSchema(db, { dimensions: 384 })

        assert.deepEqual(sent, schemaStatements({ dimensions: 384 }))
    })
})

describe("isUniqueViolation", () => {
    test("is true only for a unique violation of the named constraint", () => {
        assert.equal(isUniqueViolation({ code: "23505", constraint: "c" }, "c"), true)
        assert.equal(isUniqueViolation({ code: "23505", constraint: "other" }, "c"), false)
        assert.equal(isUniqueViolation({ code: "23503", constraint: "c" }, "c"), false)
        assert.equal(isUniqueViolation(new Error("x"), "c"), false)
        assert.equal(isUniqueViolation(null, "c"), false)
        assert.equal(isUniqueViolation("23505", "c"), false)
    })
})
