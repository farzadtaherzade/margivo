import React, { useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import {
  House,
  LibraryBig,
  Heart,
  ListOrdered,
  Settings,
  Archive,
  Search,
  Plus,
  Info,
  X,
  LayoutGrid,
  List,
  Table2,
  SlidersHorizontal,
  ArrowUp,
  ArrowDown,
  BookOpen,
  CloudDownload,
  ChevronRight,
  Check,
  Command,
  FolderOpen,
  RefreshCw,
  Ellipsis,
} from "lucide-react";
import "@fontsource-variable/inter";
import "@fontsource/newsreader/latin-500.css";
import "./style.css";
import { api, inspect, upload, percent, type Book, type Library } from "./data";
import Reader from "./Reader";
import Readest from "./Readest";
const nav = {
  Home: House,
  Library: LibraryBig,
  Favorites: Heart,
  Queue: ListOrdered,
  Archive,
  Settings,
};
type Route = keyof typeof nav;
const widgets = [
  "Continue reading",
  "Reading activity",
  "Recently added",
  "Queue",
  "Favorites",
  "Collections",
];
const img = (b: Book) => "/api/cover/" + b.id;
const viewNames = ["Grid", "List", "Table"];
const start: Library = {
  books: [],
  activity: [],
  configured: false,
  settings: {},
};
async function snapshot(db: Library) {
  const cache = await caches.open("margivo-books");
  const entries = await cache.keys();
  if (!entries.length) return;
  const books = db.books.filter((b) =>
    entries.some((k) => k.url.endsWith("/" + b.id + ".pdf")),
  );
  const copy = {
    ...db,
    configured: false,
    books,
    activity: db.activity.filter((e) => books.some((b) => b.id === e.book)),
  };
  await cache.put("/api/library", Response.json(copy));
}
function App() {
  const [db, set] = useState(start),
    [route, R] = useState<Route>("Home"),
    [ready, loaded] = useState(false);
  const [q, Q] = useState(""),
    [filter, F] = useState(""),
    [mode, M] = useState(+(localStorage.view || 0)),
    [sort, S] = useState("Newest");
  const [detail, B] = useState<Book>(),
    [handoff, setHandoff] = useState<Book>(),
    [read, A] = useState<Book>(),
    [panel, U] = useState(""),
    [note, N] = useState(""),
    [busy, W] = useState(""),
    [offline, O] = useState(false);
  const [theme, T] = useState(localStorage.theme || "Light"),
    [selected, H] = useState<string[]>([]),
    [custom, C] = useState(false),
    [items, I] = useState<
      Array<
        Awaited<ReturnType<typeof inspect>> & {
          skip: boolean;
          duplicate: boolean;
        }
      >
    >([]);
  const file = useRef<HTMLInputElement>(null),
    notice = useRef<number>(0);
  function say(s: string) {
    N(s);
    clearTimeout(notice.current);
    notice.current = window.setTimeout(() => N(""), 5500);
  }
  async function refresh() {
    try {
      const data = await api("library");
      set(data);
      O(!navigator.onLine);
      if (navigator.onLine && "caches" in window)
        snapshot(data).catch(() => {});
    } catch {
      O(true);
    } finally {
      loaded(true);
    }
  }
  useEffect(() => {
    refresh();
    const fn = () => refresh();
    addEventListener("online", fn);
    addEventListener("focus", fn);
    return () => {
      removeEventListener("online", fn);
      removeEventListener("focus", fn);
    };
  }, []);
  useEffect(() => {
    document.body.dataset.theme = theme;
    localStorage.theme = theme;
  }, [theme]);
  function go(r: Route) {
    R(r);
    Q("");
    F("");
    H([]);
    multiSet(false);
    B(undefined);
    U("");
    C(false);
    window.scrollTo(0, 0);
  }
  function open(b: Book) {
    B(undefined);
    U("");
    setHandoff(b);
  }
  useEffect(() => {
    function key(e: KeyboardEvent) {
      if (read || handoff) return;
      if ((e.ctrlKey || e.metaKey) && e.key === "k") {
        e.preventDefault();
        U("Search");
        Q("");
      }
      if (e.key === "Escape") {
        B(undefined);
        if (!busy) U("");
        H([]);
      }
    }
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [read, busy, handoff]);
  const books = db.books.filter((b) => !b.archived);
  const current = [...books].sort((a, b) => b.touched - a.touched)[0];
  const groups = [
    ...new Set(
      books
        .flatMap((b) => [
          b.folder && "Folder · " + b.folder,
          b.collection && "Collection · " + b.collection,
          ...b.tags
            .split(",")
            .filter((t) => t.trim())
            .map((t) => "Tag · " + t.trim()),
        ])
        .filter(Boolean),
    ),
  ];
  const matches = (b: Book) =>
    [b.title, b.author, b.tags, b.folder, b.collection]
      .join(" ")
      .toLowerCase()
      .includes(q.toLowerCase());
  const results = (
    route === "Archive" ? db.books.filter((b) => b.archived) : books
  )
    .filter(
      (b) =>
        matches(b) &&
        (route !== "Favorites" || b.favorite) &&
        (route !== "Queue" || b.queued) &&
        (!filter ||
          (filter === "Reading" && b.touched && percent(b) < 100) ||
          (filter === "Unread" && !b.touched) ||
          (filter === "Finished" && percent(b) === 100) ||
          filter === "Folder · " + b.folder ||
          filter === "Collection · " + b.collection ||
          b.tags.split(",").some((t) => filter === "Tag · " + t.trim())),
    )
    .sort((a, b) =>
      sort === "Title"
        ? a.title.localeCompare(b.title)
        : sort === "Progress"
          ? percent(b) - percent(a)
          : sort === "Recent"
            ? b.touched - a.touched
            : route === "Queue"
              ? a.rank - b.rank
              : 0,
    );
  async function work(label: string, fn: () => Promise<void>) {
    W(label);
    try {
      await fn();
    } catch (e) {
      say(String(e));
    } finally {
      W("");
      await refresh();
    }
  }
  function edit(b: Book, delta: Partial<Book>) {
    return api("edit/" + b.id, { ...b, ...delta });
  }
  async function change(b: Book, delta: Partial<Book>) {
    await work("Saving…", async () => {
      await edit(b, delta);
      B(undefined);
      say("Saved to library");
    });
  }
  async function review(files: File[]) {
    if (!files.length) return;
    await work("Checking PDFs…", async () => {
      const batch: typeof items = [];
      for (const f of files) {
        try {
          const item = await inspect(f);
          const duplicate =
            db.books.some((b) => b.id === item.id) ||
            batch.some((b) => b.id === item.id);
          batch.push({ ...item, duplicate, skip: duplicate });
        } catch {
          say("Skipped " + f.name + " · use an unlocked PDF up to 100 MiB.");
        }
      }
      if (batch.length) {
        I(batch);
        U("Import PDFs");
      }
    });
  }
  function showDetail(b: Book) {
    B(b);
    U("");
  }
  function card(b: Book, index = 0) {
    const marked = selected.includes(b.id);
    const toggle = () =>
      H(marked ? selected.filter((x) => x !== b.id) : [...selected, b.id]);
    return (
      <article
        key={b.id}
        className={marked ? "marked" : ""}
        draggable={route === "Queue"}
        onDragStart={(e) => e.dataTransfer.setData("text/plain", b.id)}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          const from = results.findIndex(
            (v) => v.id === e.dataTransfer.getData("text/plain"),
          );
          if (route === "Queue" && from >= 0) reorder(from, index);
        }}
      >
        <button
          className="cover"
          aria-label={"Read " + b.title}
          onClick={() => (multi ? toggle() : open(b))}
        >
          <img loading="lazy" src={img(b)} alt="" />
        </button>
        <div className="caption">
          <div className="row">
            <button className="name" onClick={() => showDetail(b)}>
              {b.title}
            </button>
            <button
              className="info"
              aria-label={"Details for " + b.title}
              onClick={() => showDetail(b)}
            >
              <Info />
            </button>
          </div>
          <small>{b.author || "Unknown author"}</small>
        </div>
        <div className="meter">
          <progress value={percent(b)} max="100" />
          {percent(b)}%
        </div>
        {route !== "Home" && multi && (
          <input
            className="select"
            type="checkbox"
            checked={marked}
            aria-label={"Select " + b.title}
            onChange={toggle}
          />
        )}
        {route === "Queue" && (
          <div className="row">
            <button
              aria-label="Move up"
              disabled={!index}
              onClick={() => reorder(index, index - 1)}
            >
              <ArrowUp />
            </button>
            <button
              aria-label="Move down"
              disabled={index === results.length - 1}
              onClick={() => reorder(index, index + 1)}
            >
              <ArrowDown />
            </button>
          </div>
        )}
      </article>
    );
  }
  function reorder(from: number, to: number) {
    const order = [...results];
    order.splice(to, 0, order.splice(from, 1)[0]);
    work("Updating queue…", async () => {
      for (const [rank, b] of order.entries()) await edit(b, { rank });
    });
  }
  const layout = db.settings.widgets || widgets;
  const [multi, multiSet] = useState(false);
  const [draft, J] = useState<string[]>([]);
  function home() {
    return (
      <>
        <div className="row spread">
          <h1>Home</h1>
          <button
            className="border"
            onClick={() => {
              J(layout);
              C(true);
            }}
          >
            <SlidersHorizontal />
            Customize
          </button>
        </div>
        {custom && (
          <section className="customize">
            {[...draft, ...widgets.filter((w) => !draft.includes(w))].map(
              (w, i) => (
                <div className="row" key={w}>
                  <label>
                    <input
                      type="checkbox"
                      checked={draft.includes(w)}
                      onChange={() =>
                        J(
                          draft.includes(w)
                            ? draft.filter((v) => v !== w)
                            : [...draft, w],
                        )
                      }
                    />
                    {w}
                  </label>
                  {draft.includes(w) && (
                    <button
                      disabled={!i}
                      aria-label={"Move up " + w}
                      onClick={() => {
                        const v = [...draft];
                        v.splice(i, 1);
                        v.splice(i - 1, 0, w);
                        J(v);
                      }}
                    >
                      <ArrowUp />
                    </button>
                  )}
                </div>
              ),
            )}
            <button
              className="primary"
              disabled={!draft.length}
              onClick={() =>
                work("Saving…", async () => {
                  await api("settings", { widgets: draft });
                  C(false);
                })
              }
            >
              Save layout
            </button>
            <button onClick={() => C(false)}>Cancel</button>
          </section>
        )}
        <div className="dashboard">
          {layout.map((w) => {
            if (w === "Continue reading" && current)
              return (
                <section key={w} className="focus">
                  <button
                    aria-label="Read current book"
                    onClick={() => open(current)}
                  >
                    <img src={img(current)} alt="" />
                  </button>
                  <div>
                    <small>
                      {current.touched
                        ? "Last preview in Margivo"
                        : "Start reading"}
                    </small>
                    <h2>{current.title}</h2>
                    <p>{current.author}</p>
                    <div className="meter">
                      <progress max="100" value={percent(current)} />
                      {percent(current)}%
                    </div>
                    <div className="row">
                      <button className="primary" onClick={() => open(current)}>
                        <BookOpen />
                        Read with Readest
                      </button>
                      <button
                        aria-label="Book details"
                        onClick={() => B(current)}
                      >
                        <Info />
                      </button>
                    </div>
                  </div>
                </section>
              );
            if (w === "Reading activity") return <Activity key={w} db={db} />;
            if (w === "Collections")
              return (
                <section className="wide" key={w}>
                  <h2>{w}</h2>
                  {groups
                    .filter((g) => g.startsWith("Collection"))
                    .map((g) => (
                      <button
                        key={g}
                        onClick={() => {
                          go("Library");
                          F(g);
                        }}
                      >
                        <FolderOpen />
                        {g.slice(13)}
                      </button>
                    ))}
                  {!books.some((b) => b.collection) && (
                    <p>Set a collection in book details to group your PDFs.</p>
                  )}
                </section>
              );
            const subset =
              w === "Queue"
                ? books.filter((b) => b.queued).sort((a, b) => a.rank - b.rank)
                : w === "Favorites"
                  ? books.filter((b) => b.favorite)
                  : books;
            return subset.length ? (
              <section className="wide" key={w}>
                <div className="row spread">
                  <h2>{w}</h2>
                  <button
                    onClick={() =>
                      go(w === "Recently added" ? "Library" : (w as Route))
                    }
                  >
                    View all <ChevronRight />
                  </button>
                </div>
                <div className="shelf">{subset.slice(0, 5).map(card)}</div>
              </section>
            ) : null;
          })}
        </div>
      </>
    );
  }
  function library() {
    return (
      <>
        <div className="row spread">
          <h1>{route}</h1>
          <div className="switch">
            <button
              onClick={() => {
                multiSet(!multi);
                H([]);
              }}
            >
              {multi ? "Done" : "Select"}
            </button>
            {[LayoutGrid, List, Table2].map((Icon, i) => (
              <button
                key={i}
                aria-label={viewNames[i]}
                className={mode === i ? "on" : ""}
                onClick={() => {
                  M(i);
                  localStorage.view = i;
                }}
              >
                <Icon />
              </button>
            ))}
          </div>
        </div>
        <div className="filters">
          <input
            type="search"
            aria-label="Search library"
            placeholder="Search title, author or tag"
            value={q}
            onChange={(e) => Q(e.target.value)}
          />
          <select
            value={filter}
            aria-label="Filter"
            onChange={(e) => F(e.target.value)}
          >
            <option value="">All books</option>
            {["Unread", "Reading", "Finished", ...groups].map((g) => (
              <option key={g}>{g}</option>
            ))}
          </select>
          {route !== "Queue" && (
            <select
              aria-label="Sort"
              value={sort}
              onChange={(e) => S(e.target.value)}
            >
              {["Newest", "Title", "Progress", "Recent"].map((v) => (
                <option key={v}>{v}</option>
              ))}
            </select>
          )}
        </div>
        {selected.length > 0 && (
          <div className="row bulk">
            {selected.length} selected{" "}
            <button onClick={() => H(results.map((b) => b.id))}>
              Select all
            </button>
            {["Favorite", "Collection", "Archive"].map((v) => (
              <button
                key={v}
                onClick={() => {
                  const name =
                    v === "Collection" ? prompt("Collection name") : "";
                  if (name === null) return;
                  work("Saving…", async () => {
                    for (const b of db.books.filter((b) =>
                      selected.includes(b.id),
                    ))
                      await edit(
                        b,
                        v === "Favorite"
                          ? { favorite: true }
                          : v === "Archive"
                            ? { archived: 1 }
                            : { collection: name },
                      );
                    H([]);
                  });
                }}
              >
                {v}
              </button>
            ))}
            <button onClick={() => H([])}>
              <X />
            </button>
          </div>
        )}
        {mode === 2 && (
          <div className="tablehead">
            Book & author <span>Progress</span>
          </div>
        )}
        <div className={"shelf mode" + mode}>{results.map(card)}</div>
        {!results.length && (
          <p>No books here yet. Try another view or filter.</p>
        )}
      </>
    );
  }
  const pending = db.books.filter((b) => b.revision !== b.backed);
  function settings() {
    return (
      <>
        <h1>Settings</h1>
        <section className="preferences">
          <h2>Appearance</h2>
          <div className="row">
            {["Light", "Dark", "Sepia", "Custom"].map((t) => (
              <button
                key={t}
                className={t === theme ? "on" : ""}
                onClick={() => T(t)}
              >
                {t}
              </button>
            ))}
            {theme === "Custom" && (
              <input
                type="color"
                aria-label="Accent"
                defaultValue={localStorage.accent || "#006450"}
                onChange={(e) => {
                  localStorage.accent = e.target.value;
                  document.body.style.setProperty("--custom", e.target.value);
                }}
              />
            )}
          </div>
          <h2 id="readest-catalog" tabIndex={-1}>
            Readest catalog
          </h2>
          <p>
            In the installed Readest app, choose + → Online Library (OPDS
            Catalogs on iOS). Add the URL below and sign in as reader with your
            Margivo password.
          </p>
          {["localhost", "127.0.0.1", "[::1]"].includes(location.hostname) && (
            <p>
              <b>This address works only on this device.</b> On a phone, use
              your private server’s HTTPS address ending in /opds.
            </p>
          )}
          <input
            aria-label="Readest catalog URL"
            readOnly
            value={location.origin + "/opds"}
            onClick={(e) => e.currentTarget.select()}
          />
          <button
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(location.origin + "/opds");
                say("Copied");
              } catch {
                say("Select and copy the address");
              }
            }}
          >
            Copy OPDS URL
          </button>
          <button
            onClick={async () => {
              try {
                const response = await fetch("/opds", { cache: "no-store" });
                const feed = new DOMParser().parseFromString(
                  await response.text(),
                  "application/xml",
                );
                if (
                  !response.ok ||
                  feed.documentElement.localName !== "feed" ||
                  feed.documentElement.namespaceURI !==
                    "http://www.w3.org/2005/Atom"
                )
                  throw Error();
                const count = feed.querySelectorAll(
                  'entry link[type="application/pdf"]',
                ).length;
                say(
                  count
                    ? "Catalog available here · " + count + " PDFs"
                    : "Catalog available here. Import a PDF first.",
                );
              } catch {
                say(
                  "Catalog unavailable. Check your connection and sign in again.",
                );
              }
            }}
          >
            Check catalog
          </button>
          <p>
            Download a book from the catalog to read it in Readest. Progress and
            highlights stay in the app you use to read.
          </p>
          {db.session && (
            <form method="post" action="/auth/logout">
              <h2>Owner session</h2>
              <p>Signing out leaves offline books and drafts on this device.</p>
              <button type="submit">Sign out</button>
            </form>
          )}
          <h2>{db.sync ? "GitHub sync" : "GitHub archive"}</h2>
          <p>
            {db.configured
              ? "Repository configured"
              : "Set MARGIVO_REPO and MARGIVO_TOKEN on the server."}{" "}
            · {pending.length} pending
          </p>
          {db.sync ? (
            <>
              <p role="status">
                {db.sync.error ||
                  (db.sync.running
                    ? "Syncing…"
                    : db.sync.last
                      ? "Last synced " + new Date(db.sync.last).toLocaleString()
                      : "Waiting for first sync")}
              </p>
              <p>
                Every {db.sync.minutes} minutes. Readest notes and progress stay
                in Readest.
              </p>
              <button
                className="primary"
                disabled={offline || !!busy}
                onClick={() =>
                  work("Syncing…", async () => {
                    const status = await api("sync", {});
                    say(status.error || "Sync complete");
                  })
                }
              >
                Sync now
              </button>
            </>
          ) : (
            <button
              className="primary"
              disabled={!db.configured || !pending.length}
              onClick={() =>
                work("Archiving…", async () => {
                  for (const b of pending) await api("backup/" + b.id, {});
                  say("Backup complete");
                })
              }
            >
              Back up now
            </button>
          )}
          <h2>Offline copies</h2>
          <p>
            Only save on a personal device. Cached PDFs can be opened locally
            without signing in.
          </p>
          <button
            className="border"
            onClick={async () => {
              await caches.delete("margivo-books");
              say("Offline data cleared");
            }}
          >
            Clear offline copies
          </button>
        </section>
      </>
    );
  }
  return (
    <div
      onDragOver={(e) => e.preventDefault()}
      onDrop={(e) => {
        e.preventDefault();
        if (e.dataTransfer.files.length)
          review(Array.from(e.dataTransfer.files));
      }}
    >
      <input
        hidden
        ref={file}
        type="file"
        multiple
        accept=".pdf,application/pdf"
        onChange={(e) => {
          review(Array.from(e.target.files || []));
          e.target.value = "";
        }}
      />
      <nav>
        <img src="/mark.svg" alt="Margivo" />
        {Object.entries(nav).map(([name, Icon]) => (
          <button
            aria-label={name}
            title={name}
            className={name === route ? "on" : ""}
            key={name}
            onClick={() => go(name as Route)}
          >
            <Icon />
            <span>{name}</span>
          </button>
        ))}
        <button className="more" onClick={() => U("More")}>
          <Ellipsis />
          <span>More</span>
        </button>
      </nav>
      <main>
        <header>
          <strong>
            <img src="/mark.svg" alt="" />
            Margivo
          </strong>
          <button title="Refresh" aria-label="Refresh" onClick={refresh}>
            <RefreshCw />
          </button>
          <button
            aria-label="Search commands"
            onClick={() => {
              Q("");
              U("Search");
            }}
          >
            <Search />
            <kbd>Ctrl K</kbd>
          </button>
          <button
            aria-label="Import PDFs"
            className="primary"
            onClick={() => file.current?.click()}
          >
            <Plus />
            <span>Import PDFs</span>
          </button>
        </header>
        {offline && <p>Offline · showing available copies</p>}
        {!ready ? (
          <p>Opening library…</p>
        ) : route === "Settings" ? (
          settings()
        ) : !books.length && route === "Home" ? (
          <div className="welcome">
            <div>
              <h1>Your reading shelf</h1>
              <p>Bring your PDFs together. Pick up where you left off.</p>
              <button className="primary" onClick={() => file.current?.click()}>
                <Plus />
                Add PDFs
              </button>
              <button
                onClick={() =>
                  work("Preparing samples…", async () =>
                    review(
                      await Promise.all(
                        [0, 1, 2, 3].map(
                          async (i) =>
                            new File(
                              [
                                await (
                                  await fetch("/samples/" + i + ".pdf")
                                ).blob(),
                              ],
                              "Studio " + i + ".pdf",
                              { type: "application/pdf" },
                            ),
                        ),
                      ),
                    ),
                  )
                }
              >
                Try four sample books <ChevronRight />
              </button>
            </div>
            <div className="art">
              {["Recursive Thinking", "Quiet Networks", "Form and Space"].map(
                (s, i) => (
                  <div key={s}>
                    {s}
                    <i />
                  </div>
                ),
              )}
            </div>
          </div>
        ) : route === "Home" ? (
          home()
        ) : (
          library()
        )}
      </main>
      {detail && (
        <div className="shade" onClick={() => B(undefined)}>
          <aside onClick={(e) => e.stopPropagation()}>
            <button aria-label="Close details" onClick={() => B(undefined)}>
              <X /> Close
            </button>
            <img src={img(detail)} alt="" />
            <h2>{detail.title}</h2>
            <p>
              {detail.author} · {detail.pages} pages · {percent(detail)}%
            </p>
            <div className="row">
              <button className="primary" onClick={() => open(detail)}>
                <BookOpen />
                Read with Readest
              </button>
              <button
                aria-label="Favorite"
                className={detail.favorite ? "on" : ""}
                onClick={() => change(detail, { favorite: !detail.favorite })}
              >
                <Heart />
              </button>
              <button
                onClick={() =>
                  change(detail, { queued: !detail.queued, rank: Date.now() })
                }
              >
                {detail.queued ? "Remove from queue" : "Add to queue"}
              </button>
            </div>
            <button
              onClick={() =>
                work("Caching…", async () => {
                  const cache = await caches.open("margivo-books");
                  await Promise.all(
                    [img(detail), "/pdf/" + detail.id + ".pdf"].map((url) =>
                      cache.add(url),
                    ),
                  );
                  await snapshot(db);
                  say("Available offline");
                })
              }
            >
              <CloudDownload />
              Save offline
            </button>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                change(
                  detail,
                  Object.fromEntries(new FormData(e.currentTarget)),
                );
              }}
            >
              {(
                ["title", "author", "folder", "collection", "tags"] as const
              ).map((k) => (
                <label key={k}>
                  {k}
                  <input
                    name={k}
                    required={k === "title"}
                    defaultValue={detail[k]}
                    placeholder={k === "tags" ? "Comma-separated" : ""}
                  />
                </label>
              ))}
              <button className="primary">Save changes</button>
              <button
                type="button"
                onClick={() =>
                  change(detail, { archived: detail.archived ? 0 : 1 })
                }
              >
                {detail.archived ? "Restore" : "Archive"}
              </button>
            </form>
          </aside>
        </div>
      )}
      {panel && (
        <div className="shade">
          <section className="modal">
            <div className="row spread">
              <h2>{panel}</h2>
              <button aria-label="Close" onClick={() => U("")}>
                <X />
              </button>
            </div>
            {panel === "Import PDFs" ? (
              <>
                {items.map((item, i) => (
                  <label className="import" key={i}>
                    <input
                      type="checkbox"
                      disabled={item.duplicate}
                      checked={!item.skip}
                      onChange={() =>
                        I(
                          items.map((x) =>
                            x === item ? { ...x, skip: !x.skip } : x,
                          ),
                        )
                      }
                    />
                    <img src={item.cover} alt="" />
                    <span>
                      {item.title}
                      <small>
                        {item.duplicate
                          ? "Duplicate"
                          : item.pages +
                            " pages · " +
                            (item.author || "Author unknown")}
                      </small>
                    </span>
                  </label>
                ))}
                <button
                  className="primary"
                  disabled={items.every((i) => i.skip)}
                  onClick={() =>
                    work("Importing…", async () => {
                      for (const item of items.filter((x) => !x.skip)) {
                        await upload(item);
                        I((prev) => prev.filter((x) => x.id !== item.id));
                      }
                      I([]);
                      go("Library");
                    })
                  }
                >
                  Import selected
                </button>
              </>
            ) : (
              <>
                {panel === "Search" && (
                  <input
                    autoFocus
                    placeholder="Search books or commands"
                    value={q}
                    onChange={(e) => Q(e.target.value)}
                  />
                )}
                {Object.keys(nav)
                  .filter(
                    (n) =>
                      panel === "More" ||
                      n.toLowerCase().includes(q.toLowerCase()),
                  )
                  .map((n) => (
                    <button key={n} onClick={() => go(n as Route)}>
                      <Command />
                      {n}
                    </button>
                  ))}
                {panel === "Search" &&
                  books.filter(matches).map((b) => (
                    <button key={b.id} onClick={() => showDetail(b)}>
                      <BookOpen />
                      {b.title}
                    </button>
                  ))}
              </>
            )}
          </section>
        </div>
      )}
      {handoff && (
        <Readest
          book={handoff}
          close={() => setHandoff(undefined)}
          preview={() => {
            A(handoff);
            setHandoff(undefined);
          }}
          settings={() => {
            setHandoff(undefined);
            go("Settings");
            requestAnimationFrame(() => {
              const heading = document.getElementById("readest-catalog");
              heading?.focus();
              heading?.scrollIntoView({ block: "start" });
            });
          }}
        />
      )}
      {read && (
        <Reader
          book={read}
          close={() => {
            A(undefined);
            refresh();
          }}
        />
      )}
      {(note || busy) && (
        <div className="toast" role="status">
          {busy || note}
        </div>
      )}
      {busy && <div className="lock" />}
    </div>
  );
}
function Activity({ db }: { db: Library }) {
  const day = (date: Date) => date.toDateString();
  const dates = Array.from({ length: 98 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() - 97 + i);
    return day(d);
  });
  const stats = dates.map((d) =>
    db.activity.filter((e) => day(new Date(e.at)) === d),
  );
  let streak = 0;
  for (let i = 97 - (stats[97].length ? 0 : 1); i >= 0 && stats[i].length; i--)
    streak++;
  const seconds = stats.flat().reduce((s, e) => s + e.seconds, 0);
  return (
    <section className="activity">
      <h2>Reading activity</h2>
      <small>Past 14 weeks · Margivo</small>
      <div className="heat">
        {stats.map((s, i) => (
          <i
            key={i}
            title={
              dates[i] +
              " · " +
              s.reduce((n, e) => n + e.pages, 0) +
              " page turns"
            }
            style={{
              opacity: s.length ? Math.min(1, 0.35 + s.length * 0.06) : 0.09,
            }}
          />
        ))}
      </div>
      <div className="row spread">
        <b>{streak} day streak</b>
        <span>{Math.floor(seconds / 60)} min</span>
        <span>{stats.flat().reduce((s, e) => s + e.pages, 0)} page turns</span>
      </div>
    </section>
  );
}
document.body.style.setProperty("--custom", localStorage.accent || "#006450");
createRoot(document.getElementById("root")!).render(<App />);
if ("serviceWorker" in navigator)
  navigator.serviceWorker
    .register("/sw.js")
    .then(async () => {
      const cache = await caches.open("margivo-shell-1");
      const assets: string[] = await (await fetch("/assets.json")).json();
      for (const url of ["/", "/assets.json", "/mark.svg", ...assets])
        if (url === "/" || !(await cache.match(url))) await cache.add(url);
    })
    .catch(() => {});
