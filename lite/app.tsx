import { createRoot } from "react-dom/client";
import { useState, useEffect } from "react";
import Reader from "../src/Reader";
import { inspect, type Book, type Reading } from "../src/data";
import { GitShelf } from "../native/GitShelf";
import "../src/style.css";
import "./lite.css";
type Item = Book & { file: Blob; cover: string };
const db = new Promise<IDBDatabase>((ok, fail) => {
  const r = indexedDB.open("margivo-lite", 1);
  r.onupgradeneeded = () =>
    r.result.createObjectStore("books", { keyPath: "id" });
  r.onsuccess = () => ok(r.result);
  r.onerror = () => fail(r.error);
});
async function all(): Promise<Item[]> {
  const d = await db;
  return new Promise((ok, fail) => {
    const r = d.transaction("books").objectStore("books").getAll();
    r.onsuccess = () => ok(r.result);
    r.onerror = () => fail(r.error);
  });
}
async function save(item: Item, expected?: number) {
  const tx = (await db).transaction("books", "readwrite"),
    s = tx.objectStore("books");
  return new Promise<void>((ok, fail) => {
    tx.oncomplete = () => ok();
    tx.onabort = () =>
      fail(tx.error || Error("Library changed. Reload first."));
    if (expected === undefined) s.add(item);
    else {
      const r = s.get(item.id);
      r.onsuccess = () => {
        if (r.result?.reading.rev !== expected) tx.abort();
        else s.put(item);
      };
    }
  });
}
async function create(file: File): Promise<Item> {
  const data = await inspect(file);
  return {
    ...data,
    folder: "",
    tags: "",
    collection: "",
    rank: 0,
    favorite: false,
    queued: false,
    archived: 0,
    backed: 0,
    revision: 0,
    added: Date.now(),
    touched: 0,
    reading: { rev: 0, page: 1, pins: [], boxes: [] },
  };
}
const path = "/Margivo/Readest/lite/";
async function sync(repo: string, token: string) {
  const shelf = await new GitShelf(repo.trim(), token.trim()).connect();
  const books = await all();
  for (const entry of await shelf.list(path)) {
    if (
      !/^[a-f0-9]{64}\.pdf$/.test(entry.name) ||
      books.some((b) => b.id + ".pdf" === entry.name)
    )
      continue;
    const data = await shelf.readBinary(entry.path);
    if (!data) throw Error("Missing file");
    const b = await create(
      new File([data], entry.name, { type: "application/pdf" }),
    );
    if (b.id + ".pdf" !== entry.name) throw Error("PDF verification failed");
    await save(b);
    books.push(b);
  }
  for (const b of books) {
    const key = path + b.id;
    if (!(await shelf.head(key + ".pdf")))
      await shelf.writeBinary(key + ".pdf", await b.file.arrayBuffer());
    const text = await shelf.readText(key + ".json");
    const other = text ? JSON.parse(text) : null;
    if (
      other &&
      (!Number.isSafeInteger(other.touched) ||
        !Number.isInteger(other.reading?.page) ||
        other.reading.page < 1 ||
        other.reading.page > b.pages ||
        !Array.isArray(other.reading.pins) ||
        !Array.isArray(other.reading.boxes))
    )
      throw Error("Invalid reading data");
    if (other && other.touched > b.touched) {
      await save(
        {
          ...b,
          touched: other.touched,
          reading: { ...other.reading, rev: b.reading.rev + 1 },
        },
        b.reading.rev,
      );
    } else if (!other || other.touched < b.touched)
      await shelf.writeText(
        key + ".json",
        JSON.stringify({ reading: b.reading, touched: b.touched }),
      );
  }
}
function App() {
  const [books, set] = useState<Item[]>([]),
    [book, open] = useState<Item>(),
    [msg, tell] = useState(""),
    [busy, wait] = useState(false),
    [query, search] = useState("");
  const refresh = async () =>
    set(
      (await all()).sort((a, b) => b.touched - a.touched || b.added - a.added),
    );
  useEffect(() => {
    refresh().catch((e) => tell(String(e)));
  }, []);
  async function run(task: () => Promise<string>) {
    wait(true);
    tell("Working…");
    try {
      tell(await task());
    } catch (e) {
      tell(String(e));
    } finally {
      await refresh().catch((e) => tell(String(e)));
      wait(false);
    }
  }
  if (book)
    return (
      <Reader
        book={book}
        file={book.file}
        close={() => {
          open(undefined);
          refresh();
        }}
        api={async (route, data) => {
          if (route === "library") return { books: await all() };
          if (!route.startsWith("read/")) return {};
          const reading = data as Reading;
          await save(
            {
              ...book,
              touched: Date.now(),
              reading: { ...reading, rev: reading.rev + 1 },
            },
            reading.rev,
          );
          return { rev: reading.rev + 1 };
        }}
      />
    );
  return (
    <div className="lite">
      <div className="bar">
        <strong>
          Margivo <small>Lite</small>
        </strong>
        <label>
          Import PDF
          <input
            type="file"
            accept="application/pdf"
            hidden
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = "";
              if (file)
                run(async () => {
                  const item = await create(file);
                  if (books.some((b) => b.id === item.id))
                    return "Already in your library.";
                  await save(item);
                  search("");
                  return "Added to your library.";
                });
            }}
          />
        </label>
      </div>
      <details>
        <summary>GitHub sync</summary>
        <p>
          Use a dedicated private repository with a README. Sync sends all PDFs
          and reading data unencrypted to the Lite folder. Latest timestamp
          wins. Limit 48 MiB per PDF. Use a token with Contents read/write for
          this repository only.
        </p>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const f = new FormData(e.currentTarget);
            run(async () => {
              await sync(String(f.get("repo")), String(f.get("token")));
              return "Library synced.";
            });
          }}
        >
          <input name="repo" required placeholder="owner/repository" />
          <input
            type="password"
            name="token"
            autoComplete="off"
            required
            placeholder="Session token"
          />
          <button disabled={busy}>Sync now</button>
        </form>
      </details>
      <h1>My library</h1>
      <input
        type="search"
        placeholder="Search title or author"
        value={query}
        onChange={(e) => search(e.target.value)}
      />
      <p role="status">
        {msg ||
          (!books.length
            ? "Import a PDF to start reading. Your library stays in this browser."
            : "")}
      </p>
      <div className="shelf">
        {books
          .filter((b) =>
            (b.title + " " + b.author)
              .toLowerCase()
              .includes(query.toLowerCase()),
          )
          .map((b) => (
            <button key={b.id} disabled={busy} onClick={() => open(b)}>
              <img alt="" src={b.cover} />
              <b>{b.title}</b>
              <small>{b.author}</small>
              <progress max={b.pages} value={b.touched ? b.reading.page : 0} />
              <small>
                {b.touched
                  ? "Page " + b.reading.page + " of " + b.pages
                  : b.pages + " pages"}
              </small>
            </button>
          ))}
      </div>
    </div>
  );
}
createRoot(document.getElementById("app")!).render(<App />);
