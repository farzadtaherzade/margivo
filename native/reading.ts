type Position = {
  progress?: [number, number] | null;
  readingStatus?: "unread" | "reading" | "finished" | "abandoned";
};

export function percent(book: Position) {
  if (book.readingStatus === "finished") return 100;
  const [page, total] = book.progress ?? [0, 0];
  if (!(page > 0 && total > 0)) return 0;
  if (page >= total) return 100;
  return Math.max(1, Math.min(99, Math.round((100 * page) / total)));
}

export function status(book: Position) {
  if (book.readingStatus) return book.readingStatus;
  const value = percent(book);
  return value === 100 ? "finished" : value ? "reading" : "unread";
}
