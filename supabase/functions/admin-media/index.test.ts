import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-media: POST upload without file returns 422",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const formData = new FormData();
    const res = await fetchFunction("/admin-media", {
      method: "POST",
      token,
      headers: { "Content-Type": "multipart/form-data" },
      body: formData,
    });
    assertEquals(res.status, 422);
  },
});

Deno.test({
  name: "admin-media: DELETE non-existent media returns 404",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-media/999999", { method: "DELETE", token });
    assertEquals(res.status, 404);
  },
});
