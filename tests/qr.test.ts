import assert from "node:assert/strict";
import { test } from "node:test";
import { qrImageUrl } from "@/lib/qr";

test("qrImageUrl encodes the data and matches the report's QR settings", () => {
  assert.equal(
    qrImageUrl("https://school.example.com/vip-intl?a=1&b=2"),
    "https://api.qrserver.com/v1/create-qr-code/?size=160x160&data=https%3A%2F%2Fschool.example.com%2Fvip-intl%3Fa%3D1%26b%3D2&color=000000&bgcolor=FFFFFF&margin=0",
  );
  assert.ok(qrImageUrl("x", 320).includes("size=320x320"));
});
