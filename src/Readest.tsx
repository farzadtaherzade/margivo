import { useEffect, useRef, useState } from "react";
import { Download, Share2, X, LibraryBig } from "lucide-react";
import type { Book } from "./data";
import "./readest.css";

type Props = {
  book: Book;
  close: () => void;
  preview: () => void;
  settings: () => void;
};

export default function Readest({ book, close, preview, settings }: Props) {
  const modal = useRef<HTMLDialogElement>(null);
  const [file, setFile] = useState<File>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const url = "/pdf/" + book.id + ".pdf";
  const name =
    (book.title
      .replace(/[\\/:*?"<>|\x00-\x1f]/g, "_")
      .replace(/\.pdf$/i, "")
      .slice(0, 120) || "Book") + ".pdf";
  const controller = useRef(new AbortController());
  useEffect(() => {
    const node = modal.current!;
    const abort = new AbortController();
    controller.current = abort;
    node.showModal();
    return () => {
      abort.abort();
      node.close();
    };
  }, []);
  const canShare =
    typeof navigator.share === "function" &&
    navigator.canShare?.({
      files: [new File(["pdf"], name, { type: "application/pdf" })],
    });
  async function share() {
    if (file) {
      try {
        await navigator.share({ files: [file] });
        setStatus("Open your library in Readest to check the import.");
      } catch (e) {
        setStatus(
          e instanceof Error && e.name === "AbortError"
            ? "Sharing canceled."
            : "Sharing unavailable. Download the PDF instead.",
        );
      }
      return;
    }
    setBusy(true);
    try {
      const response = await fetch(url, { signal: controller.current.signal });
      if (
        !response.ok ||
        !response.headers.get("content-type")?.includes("application/pdf")
      )
        throw Error();
      const pdf = new File([await response.blob()], name, {
        type: "application/pdf",
      });
      if (!navigator.canShare({ files: [pdf] })) throw Error();
      setFile(pdf);
      setStatus("Choose Readest if it appears in the share menu.");
    } catch {
      setStatus(
        "Could not prepare this file. Check your connection or use Download PDF.",
      );
    } finally {
      setBusy(false);
    }
  }
  return (
    <dialog
      className="readest"
      aria-labelledby="readest-title"
      ref={modal}
      onCancel={close}
    >
      <div className="row">
        <strong>Read with Readest</strong>
        <button aria-label="Close reading options" onClick={close}>
          <X />
        </button>
      </div>
      <div className="book-transfer">
        <img src={"/api/cover/" + book.id} alt="" />
        <div>
          <h2 id="readest-title">{book.title}</h2>
          <small>
            {book.author || "PDF"} · {book.pages} pages
          </small>
        </div>
      </div>
      <p>
        Already imported? Resume in Readest. For a new book, download the PDF
        and select it from the + menu in Readest.
      </p>
      {canShare && (
        <button className="primary" disabled={busy} onClick={share}>
          <Share2 />
          {busy
            ? "Preparing PDF…"
            : file
              ? "Share PDF…"
              : "Prepare PDF for sharing"}
        </button>
      )}
      <a className={canShare ? "" : "primary"} href={url} download={name}>
        <Download />
        Download PDF
      </a>
      {status && <p role="status">{status}</p>}
      <button onClick={settings}>
        <LibraryBig />
        Set up the Readest catalog
      </button>
      <small>
        Progress and notes stay in Readest. Margivo tracks its own previews
        separately.
      </small>
      <button onClick={preview}>Preview in Margivo</button>
    </dialog>
  );
}
