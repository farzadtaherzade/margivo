import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
export function sqlite(file) {
  const sql = new DatabaseSync(file);
  sql.exec("PRAGMA journal_mode=WAL; PRAGMA busy_timeout=5000;");
  sql.exec(readFileSync(new URL("../schema.sql", import.meta.url), "utf8"));
  return {
    prepare(query) {
      const s = sql.prepare(query);
      const make = (...args) => ({
        bind: make,
        first: () => s.get(...args),
        all: () => ({ results: s.all(...args) }),
        run: () => ({ meta: s.run(...args) }),
      });
      return make();
    },
    batch(stmts) {
      sql.exec("BEGIN IMMEDIATE");
      try {
        const results = stmts.map((s) => s.run());
        sql.exec("COMMIT");
        return results;
      } catch (e) {
        sql.exec("ROLLBACK");
        throw e;
      }
    },
    close: () => sql.close(),
  };
}
