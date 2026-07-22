import { assertEquals, assertExists } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { createTestAdmin, fetchFunction } from "../_shared/test-helpers.ts";

const RUN = !!Deno.env.get("CI");

Deno.test({
  name: "auth: POST login with valid credentials returns 200 + token",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { email, password } = await createTestAdmin();
    const res = await fetchFunction("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertExists(body.data.token);
  },
});

Deno.test({
  name: "auth: POST login with wrong password returns 401",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { email } = await createTestAdmin();
    const res = await fetchFunction("/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password: "wrong-password" }),
    });
    assertEquals(res.status, 401);
  },
});

Deno.test({
  name: "auth: GET me with valid token returns 200",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/auth/me", { method: "GET", token });
    assertEquals(res.status, 200);
    const body = await res.json();
    assertExists(body.data);
  },
});

Deno.test({
  name: "auth: GET me without token returns 401",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const res = await fetchFunction("/auth/me", { method: "GET" });
    assertEquals(res.status, 401);
  },
});

Deno.test({
  name: "auth: POST logout returns 200",
  ignore: !RUN,
  sanitizeOps: false,
  sanitizeResources: false,
  async fn() {
    const { token } = await createTestAdmin();
    const res = await fetchFunction("/auth/logout", { method: "POST", token });
    assertEquals(res.status, 200);
  },
});
