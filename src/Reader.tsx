import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  Bookmark,
  Highlighter,
  ChevronLeft,
  ChevronRight,
  Minus,
  Plus,
  Menu,
  Trash2,
} from "lucide-react";
import { api as serverApi, pdfEngine, type Book, type Reading, type Box } from "./data";
import { FindPages } from "./FindPages";
export default function Reader({
  book,
  close,
  api = serverApi,
  file,
}: {
  book: Book;
  close: () => void;
  api?: typeof serverApi;
  file?: Blob;
}) {
  const key = "draft:" + book.id;
  const [state, set] = useState<Reading>(
    () => JSON.parse(localStorage.getItem(key) || "null") || book.reading,
  );
  const current = useRef(state),
    pending = useRef(!!localStorage.getItem(key)),
    saving = useRef(false),
    rev = useRef(state.rev);
  const [remote, conflict] = useState<Reading>(),
    blocked = useRef(false);
  const [status, msg] = useState(""),
    [zoom, Z] = useState(1),
    [pen, P] = useState(false),
    [list, L] = useState(false),
    [preview, D] = useState<Box | null>(null);
  const [doc, ready] =
    useState<
      Awaited<
        ReturnType<
          Awaited<ReturnType<typeof pdfEngine>>["getDocument"]
        >["promise"]
      >
    >();
  const canvas = useRef<HTMLCanvasElement>(null),
    origin = useRef([0, 0]),
    scroller = useRef<HTMLDivElement>(null);
  const { page, pins, boxes } = state;
  function update(patch: Partial<Reading>) {
    current.current = { ...current.current, ...patch, rev: rev.current };
    pending.current = true;
    localStorage.setItem(key, JSON.stringify(current.current));
    set(current.current);
  }
  async function flush() {
    if (!pending.current || saving.current || blocked.current) return;
    saving.current = true;
    const draft = current.current;
    try {
      const saved = await api("read/" + book.id, {
        ...draft,
        rev: rev.current,
      });
      rev.current = saved.rev;
      if (current.current === draft) {
        pending.current = false;
        localStorage.removeItem(key);
        msg("Saved");
      } else
        localStorage.setItem(
          key,
          JSON.stringify({ ...current.current, rev: saved.rev }),
        );
    } catch (e) {
      msg("Local draft · " + String(e));
      if (String(e).includes("changed") || String(e).includes("conflict")) {
        try {
          const data = await api("library");
          const other = data.books.find((b: Book) => b.id === book.id)?.reading;
          if (other) {
            blocked.current = true;
            conflict(other);
          }
        } catch {}
      }
    } finally {
      saving.current = false;
    }
  }
  function log(seconds: number, pages: number) {
    if (navigator.onLine)
      api("activity/" + book.id, {
        event: crypto.randomUUID(),
        seconds,
        pages,
      }).catch(() => {});
  }
  function go(n: number) {
    if (n >= 1 && n <= book.pages && page !== n) {
      update({ page: n });
      log(0, 1);
      scroller.current?.scrollTo(0, 0);
    }
  }
  useEffect(() => {
    let disposed = false;
    (async () => {
      const pdf = await pdfEngine();
      const r = file ? new Response(file) : await fetch("/pdf/" + book.id + ".pdf");
      if (!r.ok) throw Error("PDF unavailable");
      const result = await pdf.getDocument({
        data: new Uint8Array(await r.arrayBuffer()),
        isEvalSupported: false,
      }).promise;
      if (disposed) {
        result.destroy();
        return;
      }
      ready(result);
      if (!book.touched && !pending.current) update({ page: 1 });
    })().catch(() => msg("Could not load this file. Connect and retry."));
    const timer = setInterval(flush, 1500);
    const ticks = setInterval(() => {
      if (!disposed && !document.hidden && canvas.current?.width !== 300)
        log(30, 0);
    }, 30000);
    addEventListener("online", flush);
    return () => {
      disposed = true;
      clearInterval(timer);
      clearInterval(ticks);
      removeEventListener("online", flush);
    };
  }, []);
  useEffect(
    () => () => {
      doc?.destroy();
    },
    [doc],
  );
  useEffect(() => {
    let dead = false,
      cancel = () => {};
    if (doc)
      doc.getPage(page).then((p) => {
        if (dead) return;
        const c = canvas.current!,
          v = p.getViewport({ scale: 1 }),
          viewport = p.getViewport({
            scale: Math.min(2200 / v.width, 3300 / v.height),
          });
        c.width = viewport.width;
        c.height = viewport.height;
        const task = p.render({ canvas: c, viewport });
        cancel = () => task.cancel();
        task.promise.catch(() => {
          if (!dead) msg("Could not render page");
        });
      });
    return () => {
      dead = true;
      cancel();
    };
  }, [doc, page]);
  useEffect(() => {
    const keydown = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest("input,dialog")) return;
      if (e.key === "ArrowRight") go(page + 1);
      if (e.key === "ArrowLeft") go(page - 1);
    };
    addEventListener("keydown", keydown);
    return () => removeEventListener("keydown", keydown);
  }, [page]);
  function point(e: React.PointerEvent) {
    const r = e.currentTarget.getBoundingClientRect();
    return [(e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height].map(
      (n) => Math.max(0, Math.min(1, n)),
    );
  }
  return (
    <div className="reader">
      <header>
        <button
          aria-label="Back to library"
          onClick={async () => {
            await flush();
            close();
          }}
        >
          <ArrowLeft />
        </button>
        <strong>{book.title}</strong>
        {doc && <FindPages doc={doc} go={go} />}
        <button
          aria-label="Bookmark"
          className={pins.includes(page) ? "on" : ""}
          onClick={() =>
            update({
              pins: pins.includes(page)
                ? pins.filter((p) => p !== page)
                : [...pins, page],
            })
          }
        >
          <Bookmark />
        </button>
        <button
          aria-label="Highlight"
          className={pen ? "on" : ""}
          onClick={() => P(!pen)}
        >
          <Highlighter />
        </button>
        <button aria-label="View marks" onClick={() => L(!list)}>
          <Menu />
        </button>
      </header>
      {remote && (
        <section className="conflict">
          Another device saved page {remote.page}. Choose which page and marks
          to keep.
          <button
            onClick={() => {
              pending.current = false;
              blocked.current = false;
              rev.current = remote.rev;
              set(remote);
              current.current = remote;
              localStorage.removeItem(key);
              conflict(undefined);
              msg("Loaded server copy");
            }}
          >
            Use server
          </button>
          <button
            onClick={() => {
              rev.current = remote.rev;
              blocked.current = false;
              conflict(undefined);
              flush();
            }}
          >
            Keep this device
          </button>
        </section>
      )}
      {list && (
        <section className="marks">
          {!pins.length && !boxes.length && "No marks yet"}
          {pins.map((p) => (
            <button
              key={p}
              onClick={() => {
                go(p);
                L(false);
              }}
            >
              Bookmark · {p}
            </button>
          ))}
          {boxes.map((b, i) => (
            <div className="row" key={i}>
              <button
                onClick={() => {
                  go(b.p);
                  L(false);
                }}
              >
                Highlight · {b.p}
              </button>
              <button
                aria-label="Delete highlight"
                onClick={() => update({ boxes: boxes.filter((x) => x !== b) })}
              >
                <Trash2 />
              </button>
            </div>
          ))}
        </section>
      )}
      <div className="scroll" ref={scroller}>
        <div
          className="sheet"
          style={{
            width: zoom * 100 + "%",
            maxWidth: 820 * zoom,
            touchAction: pen ? "none" : "auto",
          }}
          onPointerDown={(e) => {
            if (pen) {
              e.currentTarget.setPointerCapture(e.pointerId);
              origin.current = point(e);
            }
          }}
          onPointerMove={(e) => {
            if (!pen || !e.currentTarget.hasPointerCapture(e.pointerId)) return;
            const [a, b] = origin.current,
              [x, y] = point(e);
            D({
              p: page,
              x: Math.min(x, a),
              y: Math.min(y, b),
              w: Math.abs(x - a),
              h: Math.abs(y - b),
            });
          }}
          onPointerCancel={() => D(null)}
          onPointerUp={() => {
            if (preview && preview.w > 0.01 && preview.h > 0.002)
              update({ boxes: [...boxes, preview] });
            D(null);
            P(false);
          }}
        >
          <canvas ref={canvas} />
          {(preview ? [...boxes, preview] : boxes)
            .filter((b) => b.p === page)
            .map((b, i) => (
              <i
                key={i}
                style={{
                  left: b.x * 100 + "%",
                  top: b.y * 100 + "%",
                  width: b.w * 100 + "%",
                  height: b.h * 100 + "%",
                }}
              />
            ))}
        </div>
      </div>
      <small>
        {!doc && !status
          ? "Opening PDF…"
          : pen
            ? "Drag across the page"
            : status}
      </small>
      <footer>
        <button
          aria-label="Zoom out"
          onClick={() => Z(Math.max(0.5, zoom - 0.25))}
        >
          <Minus />
        </button>
        <button
          aria-label="Zoom in"
          onClick={() => Z(Math.min(3, zoom + 0.25))}
        >
          <Plus />
        </button>
        <button
          aria-label="Previous page"
          disabled={page === 1}
          onClick={() => go(page - 1)}
        >
          <ChevronLeft />
        </button>
        <input
          aria-label="Page"
          key={page}
          type="number"
          defaultValue={page}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.currentTarget.blur();
          }}
          onBlur={(e) => {
            go(Math.round(+e.target.value));
            e.target.value = String(page);
          }}
        />{" "}
        / {book.pages}
        <button
          aria-label="Next page"
          disabled={page === book.pages}
          onClick={() => go(page + 1)}
        >
          <ChevronRight />
        </button>
      </footer>
    </div>
  );
}
