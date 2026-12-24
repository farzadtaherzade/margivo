export function repositoryName(value: string) {
  const match =
    /^(?:https:\/\/github\.com\/)?([a-z0-9-]+)\/([a-z0-9_.-]+)\/?$/i.exec(
      value.trim(),
    );
  if (!match) return "";
  const name = match[2]!.replace(/\.git$/i, "");
  return name && !/^\.+$/.test(name) ? match[1] + "/" + name : "";
}

export function setupLinks(value: string) {
  const repo = repositoryName(value);
  const [owner, name] = repo.split("/");
  const create = new URL("https://github.com/new");
  create.searchParams.set("name", name || "margivo-library");
  create.searchParams.set("visibility", "private");
  const token = new URL(
    "https://github.com/settings/personal-access-tokens/new",
  );
  token.searchParams.set("name", "Margivo library");
  token.searchParams.set("expires_in", "30");
  token.searchParams.set("contents", "write");
  if (owner) {
    token.searchParams.set("target_name", owner);
    create.searchParams.set("owner", owner);
  }
  return { create: create.href, token: token.href };
}
