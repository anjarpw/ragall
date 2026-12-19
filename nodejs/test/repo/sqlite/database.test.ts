import assert from "node:assert/strict"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { describe, test } from "node:test"
import { all, atomically, openSqlite, violatedConstraint } from "../../../src/repo/sqlite/db.js"
import { createSchema } from "../../../src/repo/sqlite/schema.js"
import { addAnchors, count, DIMENSIONS, testDatabase } from "./testDatabase.js"

describe("createSchema", () => {
    test("can be run again, keeping what is stored", t => {
        const { db, close } = testDatabase()
        t.after(close)
        addAnchors(db, "a")
        createSchema(db, { dimensions: DIMENSIONS })
        assert.equal(count(db, "anchors"), 1)
    })

    test("rejects dimensions that are not a positive integer", t => {
        const { db, close } = testDatabase()
        t.after(close)
        for (const dimensions of [0, -1, 1.5]) {
            assert.throws(() => createSchema(db, { dimensions }), /dimensions must be a positive integer/)
        }
    })
})

describe("openSqlite", () => {
    test("keeps the data in the file, which several connections can use", t => {
        const dir = mkdtempSync(join(tmpdir(), "ragall-sqlite-"))
        t.after(() => rmSync(dir, { recursive: true }))
        const path = join(dir, "test.db")

        const first = openSqlite(path)
        createSchema(first, { dimensions: DIMENSIONS })
        const second = openSqlite(path)
        atomically(first, () => {
            addAnchors(first, "a")
            // a reader is not blocked by the write, and does not see it yet
            assert.equal(count(second, "anchors"), 0)
        })
        first.close()
        addAnchors(second, "b")
        second.close()

        const again = openSqlite(path)
        assert.deepEqual(all<{ id: string }>(again, "SELECT id FROM anchors ORDER BY id").map(row => row.id), ["a", "b"])
        again.close()
    })
})

describe("atomically", () => {
    test("undoes everything when the work throws, and can be used again", t => {
        const { db, close } = testDatabase()
        t.after(close)
        assert.throws(() => atomically(db, () => {
            addAnchors(db, "a")
            throw new Error("stop")
        }), { message: "stop" })
        assert.equal(count(db, "anchors"), 0)

        atomically(db, () => addAnchors(db, "a"))
        assert.equal(count(db, "anchors"), 1)
    })

    test("inside a transaction of the caller's, undoes only its own work", t => {
        const { db, close } = testDatabase()
        t.after(close)
        db.exec("BEGIN")
        addAnchors(db, "a")
        assert.throws(() => atomically(db, () => {
            addAnchors(db, "b")
            throw new Error("stop")
        }))
        db.exec("COMMIT")
        assert.equal(count(db, "anchors"), 1)
    })
})

describe("violatedConstraint", () => {
    test("is undefined for anything but a constraint violation", () => {
        assert.equal(violatedConstraint({ errcode: 2067 }), "unique")
        assert.equal(violatedConstraint({ errcode: 5 }), undefined)
        assert.equal(violatedConstraint(new Error("x")), undefined)
        assert.equal(violatedConstraint(null), undefined)
    })
})
