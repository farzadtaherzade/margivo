export async function connect(env, send = fetch) {
  const repo = env.MARGIVO_REPO,
    token = env.MARGIVO_TOKEN;
  if (!token || !/^[-\w]+\/[\w.-]+$/.test(repo))
    throw Error("Missing GitHub settings");
  async function api(route, body, method = body ? "POST" : "GET") {
    const r = await send("https://api.github.com/repos/" + repo + route, {
      method,
      redirect: "error",
      signal: AbortSignal.timeout(45000),
      headers: {
        Authorization: "Bearer " + token,
        "User-Agent": "Margivo",
        "Content-Type": "application/json",
      },
      body: body ? JSON.stringify(body) : undefined,
    });
    if (!r.ok) throw Error("GitHub returned " + r.status);
    return r.json();
  }
  const info = await api("");
  if (info.private !== true) throw Error("Repository must be private");
  const branch = info.default_branch
    .split("/")
    .map(encodeURIComponent)
    .join("/");
  const head = await api("/commits/" + branch);
  return { api, head, branch };
}
export async function archive(
  env,
  book,
  readPart,
  activity,
  send = fetch,
  expected,
  onManifest,
) {
  const { api, head, branch } = await connect(env, send);
  if (expected && expected !== head.sha)
    throw Error("Remote changed. Retry sync.");
  const base = "margivo/" + book.id + "/";
  const tree = [];
  if (!book.backed) {
    for (let i = 0; i < Math.ceil(book.bytes / 1048576); i++) {
      const bytes = new Uint8Array(await readPart(i));
      let binary = "";
      for (let j = 0; j < bytes.length; j += 16384)
        binary += String.fromCharCode(...bytes.subarray(j, j + 16384));
      const blob = await api("/git/blobs", {
        encoding: "base64",
        content: btoa(binary),
      });
      tree.push({
        path: base + String(i).padStart(3, "0") + ".part",
        sha: blob.sha,
      });
    }
  }
  const { backed, ...snapshot } = book;
  const content = JSON.stringify({ schema: 1, ...snapshot, activity }, null, 2);
  onManifest?.(content);
  tree.push({
    path: base + "book.json",
    content,
  });
  const next = await api("/git/trees", {
    base_tree: head.commit.tree.sha,
    tree: tree.map((i) => ({ ...i, mode: "100644", type: "blob" })),
  });
  const commit = await api("/git/commits", {
    tree: next.sha,
    parents: [head.sha],
    message: "Backup Margivo book revision " + book.revision,
  });
  await api(
    "/git/refs/heads/" + branch,
    { sha: commit.sha, force: false },
    "PATCH",
  );
  return commit.sha;
}
