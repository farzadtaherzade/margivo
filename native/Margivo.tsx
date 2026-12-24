import { useState } from "react";
import type { Book } from "@/types/book";
import BookCover from "@/components/BookCover";
import { useEnv } from "@/context/EnvContext";
import { useLibraryStore } from "@/store/libraryStore";
import { useSettingsStore } from "@/store/settingsStore";
import { FileSyncEngine } from "@/services/sync/file/engine";
import { createAppLocalStore } from "@/services/sync/file/appLocalStore";
import { GitShelf } from "./GitShelf";
import "./margivo.css";

type Props = {
  books: Book[];
  open: (book: Book) => void;
  details: (book: Book) => void;
  importFiles: () => void;
  preferences: () => void;
  advanced: () => void;
};
const local = (book: Book) => !!(book.downloadedAt || book.filePath);
const percent = (book: Book) =>
  book.readingStatus === "finished"
    ? 100
    : book.progress?.[1]
      ? Math.min(100, Math.round((100 * book.progress[0]) / book.progress[1]))
      : 0;

export default function Margivo({
  books,
  open,
  details,
  importFiles,
  preferences,
  advanced,
}: Props) {
  const { envConfig, appService } = useEnv();
  const [page, show] = useState("Home");
  const [query, search] = useState("");
  const [filter, choose] = useState("All");
  const [repo, setRepo] = useState(
    () => localStorage.getItem("margivo.repo") || "",
  );
  const [token, setToken] = useState("");
  const [busy, working] = useState(false);
  const [message, tell] = useState("");
  const [dense, setDense] = useState(
    () => localStorage.getItem("margivo.dense") === "true",
  );
  const shelf = books
    .filter((b) => !b.deletedAt)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const current =
    shelf.find(
      (b) =>
        b.readingStatus === "reading" || (percent(b) > 0 && percent(b) < 100),
    ) ?? shelf[0];
  const results = shelf.filter(
    (b) =>
      (b.title + " " + b.author)
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (filter === "All" ||
        (filter === "On device"
          ? local(b)
          : filter === "Finished"
            ? percent(b) === 100
            : filter === "Unread"
              ? percent(b) === 0
              : percent(b) > 0 && percent(b) < 100)),
  );
  async function transfer(book?: Book, read = false) {
    if (busy || !appService) return;
    if (!token || !repo) {
      show("Settings");
      tell("Connect your private repository first.");
      return;
    }
    working(true);
    tell(book ? "Downloading book…" : "Checking private library…");
    try {
      const provider = await new GitShelf(repo.trim(), token.trim()).connect();
      const store = createAppLocalStore({
        envConfig,
        appService,
        settings: useSettingsStore.getState().settings,
      });
      const engine = new FileSyncEngine(provider, store);
      localStorage.setItem("margivo.repo", repo.trim());
      if (book) {
        if (!(await engine.downloadBookFile(book)))
          throw Error("Book file not found.");
        const fresh = useLibraryStore
          .getState()
          .library.find((b) => b.hash === book.hash);
        if (!fresh || fresh.deletedAt)
          throw Error("Refresh the library and try again.");
        const saved = { ...fresh, downloadedAt: Date.now() };
        await useLibraryStore.getState().updateBook(envConfig, saved);
        tell("Available on this device.");
        if (read) open(saved);
      } else {
        const deviceId =
          localStorage.getItem("margivo.device") || crypto.randomUUID();
        localStorage.setItem("margivo.device", deviceId);
        const result = await engine.syncLibrary(
          useLibraryStore.getState().library,
          { deviceId, syncBooks: true, concurrency: 1, strategy: "silent" },
        );
        tell(
          result.failures || result.indexPushFailed
            ? "Some changes did not sync. Check repository access and retry."
            : "Library synced.",
        );
      }
    } catch {
      tell(
        "Transfer failed. Check your connection, private repository, token and file size. Retry to refresh the remote index.",
      );
    } finally {
      working(false);
    }
  }
  const read = (book: Book) =>
    local(book) ? open(book) : void transfer(book, true);
  function card(b: Book, hero = false) {
    return (
      <article key={b.hash} className={hero ? "mg-feature" : ""}>
        <button
          className="mg-cover"
          disabled={busy}
          aria-label={"Read " + b.title}
          onClick={() => read(b)}
        >
          <BookCover book={b} className="h-full w-full" />
        </button>
        <div>
          {hero && (
            <small>
              {percent(b) > 0 && percent(b) < 100
                ? "Continue reading"
                : "On your shelf"}
            </small>
          )}
          <button className="mg-title" onClick={() => details(b)}>
            {b.title}
          </button>
          <small>{b.author}</small>
          <progress
            value={percent(b)}
            max="100"
            aria-label="Reading progress"
          />
          <small>
            {b.format} · {percent(b)}% · {local(b) ? "On device" : "GitHub"}
          </small>
          <div className="mg-actions">
            {hero && (
              <button
                className="mg-main"
                disabled={busy}
                onClick={() => read(b)}
              >
                Read
              </button>
            )}
            <button onClick={() => details(b)}>Details</button>
            {!local(b) && (
              <button disabled={busy} onClick={() => transfer(b)}>
                Keep offline
              </button>
            )}
          </div>
        </div>
      </article>
    );
  }
  return (
    <section className={"mg-shell" + (dense ? " mg-dense" : "")}>
      <div className="mg-top">
        <b>Margivo</b>
        <button onClick={advanced}>All tools</button>
        <button className="mg-main" disabled={busy} onClick={importFiles}>
          + Import
        </button>
      </div>
      <div className="mg-tabs">
        {["Home", "Library", "Settings"].map((p) => (
          <button key={p} aria-pressed={p === page} onClick={() => show(p)}>
            {p}
          </button>
        ))}
      </div>
      <div className="mg-scroll" key={page}>
        {message && <p role="status">{message}</p>}
        {page === "Home" &&
          (current ? (
            <>
              {card(current, true)}
              <h2>Also on your shelf</h2>
              <div className="mg-grid">
                {shelf
                  .filter((b) => b !== current)
                  .slice(0, 8)
                  .map((b) => card(b))}
              </div>
            </>
          ) : (
            <>
              <h2>Your first book</h2>
              <p>
                Import a file from this device or connect a private GitHub
                library in Settings.
              </p>
            </>
          ))}
        {page === "Library" && (
          <>
            <h2>My library</h2>
            <input
              type="search"
              aria-label="Search books"
              placeholder="Search title or author"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
            <div className="mg-actions">
              {["All", "Reading", "Unread", "Finished", "On device"].map(
                (f) => (
                  <button
                    key={f}
                    aria-pressed={filter === f}
                    onClick={() => choose(f)}
                  >
                    {f}
                  </button>
                ),
              )}
            </div>
            <div className="mg-grid">{results.map((b) => card(b))}</div>
            {!results.length && <p>No matching books.</p>}
          </>
        )}
        {page === "Settings" && (
          <div className="mg-settings">
            <h2>Appearance</h2>
            <button
              aria-pressed={dense}
              onClick={() => {
                localStorage.setItem("margivo.dense", String(!dense));
                setDense(!dense);
              }}
            >
              Compact covers
            </button>
            <button onClick={preferences}>Reader and app settings</button>
            <h2>Private GitHub library</h2>
            <p>
              Sync now sends your books, metadata, progress and annotations to a
              dedicated private repository. Use a test library with an initial
              commit. Files stay in Git history. Alpha limit of 48 MiB per file.
            </p>
            <label>
              Repository
              <input
                value={repo}
                placeholder="owner/private-books"
                disabled={busy}
                onChange={(e) => {
                  setRepo(e.target.value);
                  setToken("");
                }}
              />
            </label>
            <label>
              Session token
              <input
                type="password"
                autoComplete="off"
                disabled={busy}
                value={token}
                onChange={(e) => setToken(e.target.value)}
              />
            </label>
            <small>
              Use a fine-grained token with Contents read/write for this
              repository only. Re-enter it after leaving this library screen.
            </small>
            <div className="mg-actions">
              <button
                className="mg-main"
                disabled={busy || !token.trim() || !repo.trim()}
                onClick={() => transfer()}
              >
                Sync now
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  setToken("");
                  setRepo("");
                  localStorage.removeItem("margivo.repo");
                  tell("Disconnected. Local books retained.");
                }}
              >
                Disconnect
              </button>
            </div>
          </div>
        )}
      </div>
    </section>
  );
}
