import test from "node:test";
import assert from "node:assert/strict";
import { repositoryName, setupLinks } from "../native/setup.ts";

test("normalize pasted GitHub links without forwarding URL parameters", () => {
  assert.equal(
    repositoryName(" https://github.com/me/my.books.git/ "),
    "me/my.books",
  );
  assert.equal(repositoryName("team-1/books"), "team-1/books");
  for (const value of [
    "foo",
    "https://example.com/me/books",
    "me/..",
    "me/books?token=secret",
    "https://github.com@evil.org/me/books",
  ]) {
    assert.equal(repositoryName(value), "");
    assert.equal(setupLinks(value).token, setupLinks("").token);
  }
});
test("only prefill the selected owner, private repository and required permission", () => {
  const links = setupLinks("team/books");
  assert.equal(new URL(links.create).searchParams.get("visibility"), "private");
  assert.equal(new URL(links.create).searchParams.get("name"), "books");
  assert.deepEqual(Object.fromEntries(new URL(links.token).searchParams), {
    name: "Margivo library",
    expires_in: "30",
    contents: "write",
    target_name: "team",
  });
});
