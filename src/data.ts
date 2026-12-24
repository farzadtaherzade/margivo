export type Box = { p: number; x: number; y: number; w: number; h: number };
export type Reading = {
  page: number;
  rev: number;
  pins: number[];
  boxes: Box[];
};
export type Book = {
  id: string;
  title: string;
  author: string;
  folder: string;
  tags: string;
  collection: string;
  rank: number;
  bytes: number;
  pages: number;
  reading: Reading;
  added: number;
  touched: number;
  favorite: boolean;
  queued: boolean;
  archived: number;
  backed: number;
  revision: number;
};
export type Library = {
  books: Book[];
  configured: boolean;
  session?: boolean;
  sync?: {
    minutes: number;
    running: boolean;
    last: number | null;
    error: string;
  };
  settings: { widgets?: string[] };
  activity: { book: string; at: number; seconds: number; pages: number }[];
};
export async function api(route: string, data?: unknown) {
  const r = await fetch(
    "/api/" + route,
    data === undefined
      ? {}
      : {
          method: "POST",
          headers: {
            "X-Margivo": "1",
            "Content-Type":
              data instanceof Blob
                ? "application/octet-stream"
                : "application/json",
          },
          body: data instanceof Blob ? data : JSON.stringify(data),
        },
  );
  if (!r.ok) throw Error((await r.text()).slice(0, 160) || "Request failed");
  return r.json();
}
export const pdfEngine = async () => {
  const pdf = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdf.GlobalWorkerOptions.workerSrc = (
    await import("pdfjs-dist/legacy/build/pdf.worker.min.mjs?url")
  ).default;
  return pdf;
};
export async function inspect(file: File) {
  if (file.size > 104857600 || (await file.slice(0, 5).text()) !== "%PDF-")
    throw Error("Choose a PDF up to 100 MiB.");
  const data = new Uint8Array(await file.arrayBuffer());
  const id = Array.from(
    new Uint8Array(await crypto.subtle.digest("SHA-256", data)),
    (b) => b.toString(16).padStart(2, "0"),
  ).join("");
  const pdf = await pdfEngine();
  const doc = await pdf.getDocument({ data, isEvalSupported: false }).promise;
  try {
    const page = await doc.getPage(1),
      info = (await doc.getMetadata()).info as {
        Title?: string;
        Author?: string;
      };
    const canvas = document.createElement("canvas"),
      viewport = page.getViewport({
        scale: 360 / page.getViewport({ scale: 1 }).width,
      });
    canvas.width = 360;
    canvas.height = Math.min(600, viewport.height);
    await page.render({ canvas, viewport }).promise;
    return {
      file,
      id,
      title: info.Title?.trim() || file.name.replace(/\.pdf$/i, ""),
      author: info.Author || "",
      pages: doc.numPages,
      bytes: file.size,
      cover: canvas.toDataURL("image/jpeg", 0.78),
    };
  } finally {
    await doc.destroy();
  }
}
export async function upload(item: Awaited<ReturnType<typeof inspect>>) {
  const { file, ...meta } = item;
  for (let i = 0; i < file.size; i += 1048576)
    await api(
      "part/" + item.id + "/" + i / 1048576,
      file.slice(i, i + 1048576),
    );
  await api("import", meta);
}
export const percent = (b: Book) =>
  Math.round(((b.touched ? b.reading.page : 0) * 100) / b.pages);
