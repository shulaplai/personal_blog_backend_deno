import { assertEquals, assertExists } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction, getAdminClient } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "admin-novels-chapters: POST create novel returns 201",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/admin-novels-chapters", {
      method: "POST",
      token,
      body: JSON.stringify({ title: "Test Novel", status: "draft" }),
    });
    assertEquals(res.status, 201);
    const body = await res.json();
    assertExists(body.data.slug);
    // Cleanup
    await getAdminClient().from("novels").delete().eq("id", body.data.id);
  },
});

Deno.test({
  name: "admin-novels-chapters: create chapter returns 201",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    // Create novel first
    const novelRes = await fetchFunction("/admin-novels-chapters", {
      method: "POST", token,
      body: JSON.stringify({ title: "Novel For Chapter", status: "draft" }),
    });
    const novelId = (await novelRes.json()).data.id;

    const res = await fetchFunction(`/admin-novels-chapters/${novelId}/chapters`, {
      method: "POST", token,
      body: JSON.stringify({ title: "Chapter 1", chapter_number: 1, status: "draft" }),
    });
    assertEquals(res.status, 201);

    // Cleanup
    await getAdminClient().from("novels").delete().eq("id", novelId);
  },
});

Deno.test({
  name: "admin-novels-chapters: chapter with mismatched novel returns 403",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    // Create two novels
    const r1 = await fetchFunction("/admin-novels-chapters", { method: "POST", token, body: JSON.stringify({ title: "Novel A", status: "draft" }) });
    const r2 = await fetchFunction("/admin-novels-chapters", { method: "POST", token, body: JSON.stringify({ title: "Novel B", status: "draft" }) });
    const novelA = (await r1.json()).data.id;
    const novelB = (await r2.json()).data.id;

    // Create chapter in novel A
    const chRes = await fetchFunction(`/admin-novels-chapters/${novelA}/chapters`, { method: "POST", token, body: JSON.stringify({ title: "Ch", chapter_number: 1 }) });
    const chId = (await chRes.json()).data.id;

    // Try to update chapter as if it belongs to novel B
    const res = await fetchFunction(`/admin-novels-chapters/${novelB}/chapters/${chId}`, { method: "PUT", token, body: JSON.stringify({ title: "Hacked" }) });
    assertEquals(res.status, 403);

    // Cleanup
    await getAdminClient().from("novels").delete().eq("id", novelA);
    await getAdminClient().from("novels").delete().eq("id", novelB);
  },
});

Deno.test({
  name: "admin-novels-chapters: DELETE novel returns 204",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const { data: novel } = await getAdminClient()
      .from("novels").insert({ user_id: (await getAdminClient().auth.getUser(token)).data.user!.id, title: "Del Novel", slug: "del-novel-" + Date.now(), status: "draft" }).select("id").single();
    const res = await fetchFunction(`/admin-novels-chapters/${novel!.id}`, { method: "DELETE", token });
    assertEquals(res.status, 204);
  },
});
