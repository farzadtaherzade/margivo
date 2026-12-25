import { useState } from "react";
import { openExternalUrl } from "@/utils/open";
import { repositoryName, setupLinks } from "./setup";
import type { Book } from "@/types/book";
import BookCover from "@/components/BookCover";
import { useEnv } from "@/context/EnvContext";
import { useLibraryStore } from "@/store/libraryStore";
import { useSettingsStore } from "@/store/settingsStore";
import { FileSyncEngine } from "@/services/sync/file/engine";
import { createAppLocalStore } from "@/services/sync/file/appLocalStore";
import { GitShelf, ShelfError } from "./GitShelf";
import { percent, status } from "./reading";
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
  const repository = repositoryName(repo);
  const links = setupLinks(repo);
  const [check, setCheck] = useState("");
  const [busy, working] = useState(false);
  const [message, tell] = useState("");
  const [dense, setDense] = useState(
    () => localStorage.getItem("margivo.dense") === "true",
  );
  const shelf = books
    .filter((b) => !b.deletedAt)
    .sort((a, b) => b.updatedAt - a.updatedAt);
  const current = shelf.find((b) => status(b) === "reading") ?? shelf[0];
  const results = shelf.filter(
    (b) =>
      (b.title + " " + b.author)
        .toLowerCase()
        .includes(query.trim().toLowerCase()) &&
      (filter === "All" ||
        (filter === "On device"
          ? local(b)
          : status(b) === filter.toLowerCase())),
  );
  async function testConnection() {
    if (busy || !repository || !token.trim()) return;
    working(true);
    tell("");
    setCheck("Checking private repository…");
    try {
      await new GitShelf(repository, token.trim()).connect();
      setCheck(
        "Read access confirmed. No books uploaded. Write access is checked during sync.",
      );
    } catch (error) {
      setCheck(
        error instanceof ShelfError
          ? error.message
          : "Could not connect. Check your network and try again.",
      );
    } finally {
      working(false);
    }
  }
  async function transfer(book?: Book, read = false) {
    if (busy || !appService) return;
    if (!token.trim() || !repository) {
      show("Settings");
      tell("Connect your private repository first.");
      return;
    }
    working(true);
    tell(book ? "Downloading book…" : "Checking private library…");
    try {
      setCheck("");
      const provider = await new GitShelf(repository, token.trim()).connect();
      const store = createAppLocalStore({
        envConfig,
        appService,
        settings: useSettingsStore.getState().settings,
      });
      const engine = new FileSyncEngine(provider, store);
      localStorage.setItem("margivo.repo", repository);
      if (book) {
        if (!(await engine.downloadBookFile(book)))
          throw new ShelfError(
            "Book file not found. Sync the device with the original file first.",
          );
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
        provider.checkTransfer();
        tell(
          result.failures || result.indexPushFailed
            ? "Some changes did not sync. Check repository access and retry."
            : "Library synced.",
        );
      }
    } catch (error) {
      tell(
        error instanceof ShelfError
          ? error.message
          : "Transfer failed. Check your connection, private repository, token and file size. Retry to refresh the remote index.",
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
              {status(b) === "reading" ? "Continue reading" : "On your shelf"}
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
        <button disabled={busy} onClick={advanced}>
          All tools
        </button>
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
        {page !== "Settings" && message && <p role="status">{message}</p>}
        {page === "Home" &&
          (current ? (
            <>
              {card(current, true)}
              {shelf.length > 1 && <h2>Also on your shelf</h2>}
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
              {[
                "All",
                "Reading",
                "Unread",
                "Finished",
                "Abandoned",
                "On device",
              ].map((f) => (
                <button
                  key={f}
                  aria-pressed={filter === f}
                  onClick={() => choose(f)}
                >
                  {f}
                </button>
              ))}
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
              A repository is a folder on GitHub that keeps your books and
              reading history in sync across devices.
            </p>
            <div className="mg-step">
              <strong>1. Choose a private repository</strong>
              <p id="mg-repo-help">
                Use a separate repository for your books. Creating one? Keep it{" "}
                <b>Private</b>, turn on <b>Add README</b>, then choose{" "}
                <b>Create repository</b>.
              </p>
              <button
                type="button"
                className="mg-link"
                onClick={() => openExternalUrl(links.create)}
              >
                Create repository on GitHub ↗
              </button>
              <label>
                Repository
                <input
                  value={repo}
                  placeholder="username/margivo-library"
                  aria-describedby="mg-repo-help mg-repo-format"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  disabled={busy}
                  onChange={(e) => {
                    setRepo(e.target.value);
                    setToken("");
                    setCheck("");
                    tell("");
                  }}
                />
              </label>
              <small id="mg-repo-format">
                {repository
                  ? "Selected repository · " + repository
                  : "Paste the GitHub repository URL or enter owner/repository."}
              </small>
            </div>
            <div className="mg-step">
              <strong>2. Create a session token</strong>
              <p id="mg-token-help">
                A token lets Margivo access your library without your GitHub
                password. The link opens a fine-grained token form with a
                suggested 30-day expiry.
              </p>
              <ol>
                <li>
                  Under <b>Repository access</b>, choose{" "}
                  <b>Only select repositories</b> and select{" "}
                  <b>{repository || "your library repository"}</b> only.
                </li>
                <li>
                  Check that <b>Contents</b> is set to <b>Read and write</b>.
                </li>
                <li>
                  Choose <b>Generate token</b>, copy it once and paste it below.
                </li>
              </ol>
              <button
                type="button"
                className="mg-link"
                disabled={!repository || busy}
                onClick={() => openExternalUrl(links.token)}
              >
                Create token on GitHub ↗
              </button>
              {!repository && (
                <small>Enter the repository above to enable this link.</small>
              )}
              <label>
                Session token
                <input
                  type="password"
                  aria-describedby="mg-token-help mg-session"
                  autoComplete="off"
                  disabled={busy || !repository}
                  value={token}
                  onChange={(e) => {
                    setToken(e.target.value);
                    setCheck("");
                    tell("");
                  }}
                />
              </label>
              <small id="mg-session">
                Keep this token secret. Margivo keeps it in memory until you
                disconnect or leave the library. Disconnecting does not revoke
                it on GitHub.
              </small>
              <button
                type="button"
                className="mg-link"
                onClick={() =>
                  openExternalUrl(
                    "https://github.com/settings/personal-access-tokens",
                  )
                }
              >
                Manage or revoke tokens ↗
              </button>
            </div>
            <strong>3. Check access and sync</strong>
            <p>
              Test connection only checks read access. Sync now uploads books,
              progress and notes without extra encryption. Files stay in Git
              history. Limit 48 MiB per file.
            </p>
            {(check || message) && <p role="status">{check || message}</p>}
            <div className="mg-actions">
              <button
                disabled={busy || !token.trim() || !repository}
                onClick={testConnection}
              >
                Test connection
              </button>
              <button
                className="mg-main"
                disabled={busy || !token.trim() || !repository}
                onClick={() => transfer()}
              >
                Sync now
              </button>
              <button
                disabled={busy}
                onClick={() => {
                  setToken("");
                  setRepo("");
                  setCheck("");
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
