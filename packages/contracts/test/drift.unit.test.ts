import { mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, test } from "vitest";
import { differences, generate, write } from "../src/generate.ts";

test("the committed files are in step with the source", () => {
  expect(differences(generate())).toEqual([]);
});

test("a changed, a missing and an extra file are each reported", () => {
  const root = mkdtempSync(join(tmpdir(), "aidar-contracts-"));
  const files = generate();
  expect(differences(files, root).length).toBe(files.size);
  write(files, root);
  expect(differences(files, root)).toEqual([]);
  expect(readdirSync(root).sort()).toEqual([...files.keys()].sort());
  writeFileSync(join(root, "openapi.json"), "{}\n");
  writeFileSync(join(root, "old.json"), "{}\n");
  expect(differences(files, root)).toEqual(["openapi.json", "old.json"]);
});
