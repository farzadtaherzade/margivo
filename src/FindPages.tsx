import { useEffect, useRef, useState } from "react";
import { Search, X } from "lucide-react";
import type { PDFDocumentProxy } from "pdfjs-dist";

type Hit = { page: number; label: string };
const normalize = (s: string) =>
  s.normalize("NFKC").replace(/\s+/g, " ").trim();

export function FindPages({
  doc,
  go,
}: {
  doc: PDFDocumentProxy;
  go: (p: number) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [hits, setHits] = useState<Hit[]>([]);
  const [status, setStatus] = useState("");
  function show() {
    dialog.current?.showModal();
    setOpen(true);
    input.current?.focus();
  }
  useEffect(() => {
    function shortcut(e: KeyboardEvent) {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "f") {
        e.preventDefault();
        show();
        input.current?.select();
      }
    }
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  }, []);
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const term = normalize(query).toLowerCase();
    const found: Hit[] = [];
    setHits([]);
    setStatus(term ? "Searching…" : "Loading contents…");
    async function run() {
      if (!term) {
        const outline = await doc.getOutline();
        const queue = [...(outline || [])];
        while (queue.length && !cancelled) {
          const item = queue.shift()!;
          queue.unshift(...item.items);
          try {
            const dest =
              typeof item.dest === "string"
                ? await doc.getDestination(item.dest)
                : item.dest;
            if (!dest) continue;
            const index =
              typeof dest[0] === "number"
                ? dest[0]
                : await doc.getPageIndex(dest[0]);
            if (index >= 0 && index < doc.numPages)
              found.push({ page: index + 1, label: item.title });
          } catch {
            /* Skip invalid PDF destinations. */
          }
        }
        if (cancelled) return;
        setHits(found);
        setStatus(
          found.length
            ? "Contents"
            : "No table of contents. Search the text or enter a page number in the reader.",
        );
        return;
      }
      let failed = 0;
      for (let page = 1; page <= doc.numPages && !cancelled; page++) {
        try {
          const pdfPage = await doc.getPage(page);
          if (cancelled) return;
          const content = await pdfPage.getTextContent();
          const line = normalize(
            content.items
              .map((item) => ("str" in item ? item.str : ""))
              .join(" "),
          );
          const pos = line.toLowerCase().indexOf(term);
          if (pos >= 0)
            found.push({
              page,
              label:
                (pos > 36 ? "…" : "") +
                line.slice(Math.max(0, pos - 36), pos + term.length + 65) +
                (pos + term.length + 65 < line.length ? "…" : ""),
            });
        } catch {
          failed++;
        }
        if (cancelled) return;
        if (page % 10 === 0) {
          setHits([...found]);
          setStatus("Searching page " + page + " of " + doc.numPages);
        }
      }
      if (cancelled) return;
      setHits(found);
      setStatus(
        (found.length
          ? "Matching pages · " + found.length
          : "No matches. Scanned pages may have no searchable text.") +
          (failed ? " Pages skipped · " + failed : ""),
      );
    }
    const timer = setTimeout(
      () =>
        run().catch(() => {
          if (!cancelled)
            setStatus("Could not read the contents. Try searching for a word.");
        }),
      term ? 300 : 0,
    );
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [doc, open, query]);
  return (
    <>
      <button
        aria-label="Find in book"
        title="Find in book (Ctrl / Cmd + F)"
        onClick={show}
      >
        <Search />
      </button>
      <dialog
        ref={dialog}
        className="find-pages"
        aria-label="Find in book"
        onClose={() => setOpen(false)}
      >
        <div className="row">
          <input
            ref={input}
            aria-label="Search PDF text"
            placeholder="Search PDF text"
            type="search"
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                dialog.current?.close();
              }
            }}
            value={query}
            onChange={(e) => setQuery(e.currentTarget.value)}
          />
          <button
            aria-label="Close search"
            onClick={() => dialog.current?.close()}
          >
            <X />
          </button>
        </div>
        <p role="status">{status}</p>
        {hits.map((h, i) => (
          <button
            key={i}
            onClick={() => {
              dialog.current?.close();
              go(h.page);
            }}
          >
            <b>p. {h.page}</b>
            <span>{h.label}</span>
          </button>
        ))}
      </dialog>
    </>
  );
}
