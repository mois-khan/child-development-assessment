import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

function walk(dir: string, out: string[] = []): string[] {
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx?$/.test(name)) out.push(p);
  }
  return out;
}

test("destructive actions use the confirmation modal, never the browser's confirm()", () => {
  const offenders = [...walk("app"), ...walk("components")].filter((f) =>
    /\bwindow\.confirm\(/.test(readFileSync(f, "utf8")),
  );
  assert.deepEqual(offenders, []);
});

test("ConfirmDeleteButton opens a dialog instead of arming on a second click", () => {
  const src = readFileSync("components/ui/confirm-delete-button.tsx", "utf8");
  assert.match(src, /ConfirmDialog/);
  assert.doesNotMatch(src, /Click again/);
});
