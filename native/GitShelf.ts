// Margivo native alpha. The Readest sync engine supplies logical file paths.
type Entry = { sha: string; size: number };
export class ShelfError extends Error {}
const limit = 48 * 1024 * 1024;
const tooLarge = "A file exceeds the 48 MiB alpha limit.";
export class GitShelf {
  private failure?: ShelfError;
  // Readest treats some remote failures as optional. Never publish a new
  // index from a partial snapshot or report success after such a failure.
  checkTransfer() {
    if (this.failure) throw this.failure;
  }
  private fail(error: unknown): never {
    this.failure ??=
      error instanceof ShelfError
        ? error
        : new ShelfError(
            "Transfer interrupted. Check your connection and sync again.",
          );
    throw this.failure;
  }
  readonly rootPath = "/Margivo";
  private files = new Map<string, Entry>();
  private branch = "";
  private commit = "";
  private tree = "";
  private queue = Promise.resolve();
  private repo: string;
  private token: string;
  private send: typeof fetch;
  constructor(repo: string, token: string, send: typeof fetch = fetch.bind(globalThis)) {
    this.repo = repo;
    this.token = token;
    this.send = send;
    if (
      !/^[a-z0-9-]+\/[a-z0-9_.-]+$/i.test(repo) ||
      /^\.+$/.test(repo.split("/")[1]!) ||
      !token
    )
      throw new ShelfError("Enter owner/repository and a repository token.");
  }
  private async api(
    path: string,
    body?: unknown,
    method = body ? "POST" : "GET",
  ) {
    const r = await this.send(
      "https://api.github.com/repos/" + this.repo + path,
      {
        method,
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.timeout(60000),
        headers: {
          Authorization: "Bearer " + this.token,
          Accept: "application/vnd.github+json",
          "Content-Type": "application/json",
        },
        body: body ? JSON.stringify(body) : undefined,
      },
    );
    if (!r.ok) {
      const hints: Record<number, string> = {
        401: "Check whether your session token has expired.",
        403: "Check Contents read/write permission and GitHub rate limits.",
        404: "Check the repository name and token access.",
        409: "Initialize an empty repository with a README or sync again to refresh changes.",
        422: "The branch may have changed. Sync again and check branch rules.",
        429: "Wait for the GitHub rate limit to reset before syncing again.",
      };
      throw new ShelfError(
        "GitHub " +
          r.status +
          ". " +
          (hints[r.status] ?? "Try syncing again later."),
      );
    }
    return r.json();
  }
  async connect() {
    const info = await this.api("");
    if (info.private !== true)
      throw new ShelfError("Use a dedicated private repository.");
    this.branch = info.default_branch
      .split("/")
      .map(encodeURIComponent)
      .join("/");
    const head = await this.api("/commits/" + this.branch);
    const index = await this.api(
      "/git/trees/" + head.commit.tree.sha + "?recursive=1",
    );
    if (index.truncated)
      throw new ShelfError("The GitHub index is incomplete.");
    this.files.clear();
    for (const f of index.tree)
      if (
        f.type === "blob" &&
        f.mode === "100644" &&
        f.path.startsWith("Margivo/Readest/")
      )
        this.files.set("/" + f.path, { sha: f.sha, size: f.size });
    this.commit = head.sha;
    this.tree = head.commit.tree.sha;
    return this;
  }
  async ensureDir(_paths: string[]) {}
  async deleteDir(_path: string) {
    throw Error("Remote folder removal is disabled in this alpha.");
  }
  async list(path: string) {
    const prefix = path.replace(/\/+$/, "") + "/";
    const seen = new Set<string>();
    const out = [];
    for (const [key, f] of this.files) {
      if (!key.startsWith(prefix)) continue;
      const rest = key.slice(prefix.length),
        name = rest.split("/")[0]!;
      if (!name || seen.has(name)) continue;
      seen.add(name);
      const isDirectory = rest.includes("/");
      out.push({
        name,
        path: prefix + name,
        isDirectory,
        size: isDirectory ? undefined : f.size,
      });
    }
    return out;
  }
  async head(path: string) {
    const f = this.files.get(path);
    return f ? { size: f.size, etag: f.sha } : null;
  }
  async readBinary(path: string) {
    return this.fetchBytes(path).catch((e) => this.fail(e));
  }
  private async fetchBytes(path: string) {
    const f = this.files.get(path);
    if (!f) return null;
    if (f.size > limit) throw new ShelfError(tooLarge);
    const blob = await this.api("/git/blobs/" + f.sha);
    if (blob.encoding !== "base64" || blob.sha !== f.sha)
      throw new ShelfError("Invalid blob response");
    const raw = atob(blob.content);
    if (raw.length !== f.size) throw new ShelfError("Incomplete file");
    const data = new Uint8Array(raw.length);
    for (let i = 0; i < raw.length; i++) data[i] = raw.charCodeAt(i);
    return data.buffer;
  }
  async readText(path: string) {
    const bytes = await this.readBinary(path);
    return bytes === null ? null : new TextDecoder().decode(bytes);
  }
  writeText(path: string, body: string) {
    return this.writeBinary(
      path,
      new TextEncoder().encode(body).buffer as ArrayBuffer,
    );
  }
  writeBinary(path: string, body: ArrayBuffer) {
    const write = this.queue
      .then(async () => {
        this.checkTransfer();
        if (
          !this.commit ||
          !path.startsWith("/Margivo/Readest/") ||
          path
            .slice(1)
            .split("/")
            .some((s) => !s || s === "." || s === ".." || s.includes("\\"))
        )
          throw Error("Invalid sync path");
        if (body.byteLength > limit) throw new ShelfError(tooLarge);
        const info = await this.api("");
        if (info.private !== true)
          throw new ShelfError("Repository must remain private.");
        const bytes = new Uint8Array(body);
        let raw = "";
        for (let i = 0; i < bytes.length; i += 16384)
          raw += String.fromCharCode(...bytes.subarray(i, i + 16384));
        const blob = await this.api("/git/blobs", {
          encoding: "base64",
          content: btoa(raw),
        });
        if (blob.sha === this.files.get(path)?.sha) return;
        const tree = await this.api("/git/trees", {
          base_tree: this.tree,
          tree: [
            {
              path: path.slice(1),
              mode: "100644",
              type: "blob",
              sha: blob.sha,
            },
          ],
        });
        const commit = await this.api("/git/commits", {
          tree: tree.sha,
          parents: [this.commit],
          message: "Update Margivo library",
        });
        await this.api(
          "/git/refs/heads/" + this.branch,
          { sha: commit.sha, force: false },
          "PATCH",
        );
        this.commit = commit.sha;
        this.tree = tree.sha;
        this.files.set(path, { size: bytes.length, sha: blob.sha });
      })
      .catch((e) => this.fail(e));
    this.queue = write.catch(() => {});
    return write;
  }
}
