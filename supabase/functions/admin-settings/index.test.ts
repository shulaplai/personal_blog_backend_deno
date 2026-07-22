import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-settings: PUT with valid settings returns 200",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-settings", {
      method: "PUT",
      token,
      body: JSON.stringify({ settings: [{ key: "test_key", value: "test_value" }] }),
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertEquals(body.message, "Settings updated successfully");
    assertEquals(Array.isArray(body.data), true);
  },
});

Deno.test({
  name: "admin-settings: PUT with empty settings returns 422",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-settings", {
      method: "PUT",
      token,
      body: JSON.stringify({ settings: [] }),
    });
    assertEquals(res.status, 422);
  },
});

Deno.test({
  name: "admin-settings: PUT without auth returns 401",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const res = await fetchFunction("/admin-settings", {
      method: "PUT",
      body: JSON.stringify({ settings: [{ key: "x", value: "y" }] }),
    });
    assertEquals(res.status, 401);
  },
});

Deno.test({
  name: "admin-settings: GET returns 405",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-settings", { method: "GET", token });
    assertEquals(res.status, 405);
  },
});
