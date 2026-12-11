import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { isSchoolHost, mainHostRedirect, publicSchoolPath, routeSchoolHost, schoolHostUrl } from "@/lib/school-host";

const HOST = "school.kaushalyageniuskidprogram.com";

describe("isSchoolHost", () => {
  test("matches the configured host, case and port insensitive", () => {
    assert.equal(isSchoolHost(HOST, HOST), true);
    assert.equal(isSchoolHost("SCHOOL.kaushalyageniuskidprogram.com:443", HOST), true);
    assert.equal(isSchoolHost("school.localhost:3000", "school.localhost:3000"), true);
  });
  test("the main host and an unconfigured setup are not the school host", () => {
    assert.equal(isSchoolHost("kaushalyageniuskidprogram.com", HOST), false);
    assert.equal(isSchoolHost(HOST, null), false);
    assert.equal(isSchoolHost(null, HOST), false);
  });
});

describe("routeSchoolHost", () => {
  test("root opens the school landing page and /join the sign-in", () => {
    assert.deepEqual(routeSchoolHost("/"), { rewrite: "/school-portal" });
    assert.deepEqual(routeSchoolHost("/join"), { rewrite: "/school-portal/sign-in" });
  });
  test("a school's link opens its parent landing and sign-up", () => {
    assert.deepEqual(routeSchoolHost("/vip-intl"), { rewrite: "/s/vip-intl" });
    assert.deepEqual(routeSchoolHost("/vip-intl/"), { rewrite: "/s/vip-intl" });
    assert.deepEqual(routeSchoolHost("/vip-intl/join"), { rewrite: "/s/vip-intl/join" });
  });
  test("app routes, assets and unknown shapes pass through", () => {
    for (const p of ["/dashboard", "/school", "/children/abc", "/_next/static/x.js", "/favicon.ico",
                     "/vip-intl/other", "/VIP", "/api/x", "/report/abc", "/s/vip-intl"]) {
      assert.equal(routeSchoolHost(p), null, p);
    }
  });
});

describe("mainHostRedirect", () => {
  test("a school goes to its portal on the school host", () => {
    assert.equal(mainHostRedirect({ isSchool: true, memberSlug: null }), "/school");
  });
  test("a school's parent goes to their school's page", () => {
    assert.equal(mainHostRedirect({ isSchool: false, memberSlug: "vip-intl" }), "/vip-intl");
  });
  test("a KDSP parent stays", () => {
    assert.equal(mainHostRedirect({ isSchool: false, memberSlug: null }), null);
  });
});

describe("schoolHostUrl", () => {
  test("https for real hosts, http for localhost", () => {
    assert.equal(schoolHostUrl("/vip-intl", HOST), `https://${HOST}/vip-intl`);
    assert.equal(schoolHostUrl("/vip-intl", "school.localhost:3000"), "http://school.localhost:3000/vip-intl");
  });
  test("null when the school host is not configured", () => {
    assert.equal(schoolHostUrl("/x", null), null);
  });
});

describe("publicSchoolPath", () => {
  test("internal school pages map to their public school-host path", () => {
    assert.equal(publicSchoolPath("/s/vip-intl"), "/vip-intl");
    assert.equal(publicSchoolPath("/s/vip-intl/join"), "/vip-intl/join");
    assert.equal(publicSchoolPath("/school-portal"), "/");
    assert.equal(publicSchoolPath("/school-portal/sign-in"), "/join");
  });
  test("other paths are not school pages", () => {
    assert.equal(publicSchoolPath("/school"), null);
    assert.equal(publicSchoolPath("/dashboard"), null);
    assert.equal(publicSchoolPath("/s/BAD"), null);
  });
});
