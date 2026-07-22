import { assertEquals, assertExists } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction, getAdminClient } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-projects: POST create project returns 201",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-projects", {
      method: "POST",
      token,
      body: JSON.stringify({ title: "Test Project", status: "draft" }),
    });
    assertEquals(res.status, 201);
    const body = await res.json();
    assertExists(body.data.slug);
    // Cleanup
    await getAdminClient().from("projects").delete().eq("id", body.data.id);
  },
});

Deno.test({
  name: "admin-projects: POST without title returns 422",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-projects", { method: "POST", token, body: JSON.stringify({}) });
    assertEquals(res.status, 422);
  },
});

Deno.test({
  name: "admin-projects: DELETE returns 204",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const { data: proj } = await getAdminClient()
      .from("projects").insert({ user_id: (await getAdminClient().auth.getUser(token)).data.user!.id, title: "Del", slug: "del-" + Date.now(), status: "draft" }).select("id").single();
    const res = await fetchFunction(`/admin-projects/${proj!.id}`, { method: "DELETE", token });
    assertEquals(res.status, 204);
  },
});
