import { assertEquals, assertExists } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction, getAdminClient } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-posts: POST create post returns 201 with slug",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-posts", {
      method: "POST",
      token,
      body: JSON.stringify({ title: "Test Post", status: "draft" }),
    });
    assertEquals(res.status, 201);
    const body = await res.json();
    assertEquals(body.message, "Post created successfully");
    assertExists(body.data.slug);

    // Cleanup
    await getAdminClient().from("posts").delete().eq("id", body.data.id);
  },
});

Deno.test({
  name: "admin-posts: POST without title returns 422",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-posts", {
      method: "POST",
      token,
      body: JSON.stringify({}),
    });
    assertEquals(res.status, 422);
  },
});

Deno.test({
  name: "admin-posts: DELETE post returns 204",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    // Create first
    const { data: post } = await getAdminClient()
      .from("posts").insert({ user_id: (await getAdminClient().auth.getUser(token)).data.user!.id, title: "To Delete", slug: "to-delete-" + Date.now(), status: "draft" }).select("id").single();
    const res = await fetchFunction("/admin-posts", { method: "DELETE", token });
    assertEquals(res.status, 400); // requires ID in path
    const res2 = await fetchFunction(`/admin-posts/${post!.id}`, { method: "DELETE", token });
    assertEquals(res2.status, 204);
  },
});

Deno.test({
  name: "admin-posts: GET returns 405",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-posts", { method: "GET", token });
    assertEquals(res.status, 405);
  },
});

Deno.test({
  name: "admin-posts: without auth returns 401",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const res = await fetchFunction("/admin-posts", {
      method: "POST",
      body: JSON.stringify({ title: "No Auth" }),
    });
    assertEquals(res.status, 401);
  },
});
