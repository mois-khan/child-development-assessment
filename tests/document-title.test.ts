import assert from "node:assert/strict";
import { test } from "node:test";

// Walk finding: the header's brand title overwrote the report's own title
// (the saved PDF's file name) once the account finished loading.
import { claimDocumentTitle, setBrandTitle } from "@/lib/document-title";

(globalThis as { document?: { title: string } }).document = { title: "start" };

test("a claimed title is not overwritten by the brand title", () => {
  const release = claimDocumentTitle("Anu ECCTR-IV Report");
  setBrandTitle("Green Valley School");
  assert.equal(document.title, "Anu ECCTR-IV Report");
  release();
  assert.equal(document.title, "start");
});

test("with no claim, the brand title applies", () => {
  setBrandTitle("Green Valley School");
  assert.equal(document.title, "Green Valley School");
});
