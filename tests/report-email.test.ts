import assert from "node:assert/strict";
import { test } from "node:test";

import { reportEmailSender } from "@/lib/email/send";

// Final review I3: a school report is emailed under the school's name.
test("KDSP report keeps the configured sender name", () => {
  assert.deepEqual(reportEmailSender('"KGKP Team" <hi@x.in>', null), { email: "hi@x.in", name: "KGKP Team" });
  assert.deepEqual(reportEmailSender("hi@x.in", null), { email: "hi@x.in", name: "Kaushalya Genius Kid Program" });
});

test("school report is sent as the school", () => {
  assert.deepEqual(reportEmailSender('"KGKP Team" <hi@x.in>', "VIP International"), {
    email: "hi@x.in",
    name: "VIP International",
  });
});
