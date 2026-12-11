import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { resolveReportContact } from "@/lib/report-contact";

const child = { parentPhone: "90000 11111", parentEmail: "guardian@example.com" };

describe("resolveReportContact: whose mobile and email go on page 1", () => {
  test("a parent's report carries the parent's own mobile and email", () => {
    assert.deepEqual(
      resolveReportContact({ accountType: "parent", phone: "98765 43210", email: "parent@example.com" }, child),
      { phone: "98765 43210", email: "parent@example.com" },
    );
  });

  test("a school-owned child's report carries the guardian's", () => {
    assert.deepEqual(
      resolveReportContact({ accountType: "school", phone: "school line", email: "school@example.com" }, child),
      { phone: "90000 11111", email: "guardian@example.com" },
    );
  });

  test("a guardian with no details gives blanks, never the school's own", () => {
    assert.deepEqual(
      resolveReportContact({ accountType: "school", phone: "school line", email: "school@example.com" }, {}),
      { phone: "", email: "" },
    );
  });

  test("a parent with no mobile falls back to nothing, not the child's guardian fields", () => {
    assert.deepEqual(resolveReportContact({ accountType: "parent", phone: "", email: "p@x.com" }, child), {
      phone: "",
      email: "p@x.com",
    });
  });

  test("no account row (unreadable) falls back to the child's own contact fields", () => {
    assert.deepEqual(resolveReportContact(null, child), { phone: "90000 11111", email: "guardian@example.com" });
  });
});
