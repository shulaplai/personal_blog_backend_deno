import { assertEquals, assertStringIncludes } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  badRequest,
  unauthenticated,
  forbidden,
  notFound,
  methodNotAllowed,
  conflict,
  validationFailed,
  internalError,
} from "./errors.ts";

Deno.test("badRequest: returns 400 with message", async () => {
  const res = badRequest("Something wrong");
  assertEquals(res.status, 400);
  const body = await res.json();
  assertEquals(body.message, "Something wrong");
});

Deno.test("unauthenticated: returns 401", () => {
  assertEquals(unauthenticated().status, 401);
});

Deno.test("forbidden: returns 403", () => {
  assertEquals(forbidden().status, 403);
});

Deno.test("notFound: returns 404 with default message", async () => {
  const res = notFound();
  assertEquals(res.status, 404);
  const body = await res.json();
  assertEquals(body.message, "Not found");
});

Deno.test("notFound: returns 404 with custom message", async () => {
  const res = notFound("Post not found");
  const body = await res.json();
  assertEquals(body.message, "Post not found");
});

Deno.test("methodNotAllowed: returns 405", () => {
  assertEquals(methodNotAllowed().status, 405);
});

Deno.test("conflict: returns 409 with message", async () => {
  const res = conflict("Slug already taken");
  assertEquals(res.status, 409);
  const body = await res.json();
  assertEquals(body.message, "Slug already taken");
});

Deno.test("validationFailed: returns 422 with errors object", async () => {
  const res = validationFailed({ title: ["Title is required"] });
  assertEquals(res.status, 422);
  const body = await res.json();
  assertEquals(body.errors.title[0], "Title is required");
});

Deno.test("internalError: returns 500 with generic message, not real error", async () => {
  const res = internalError(new Error("DB connection refused"));
  assertEquals(res.status, 500);
  const body = await res.json();
  assertEquals(body.message, "Internal server error");
  // Must NOT leak the real error message
  assertEquals("error" in body, false);
});

Deno.test("all responses include CORS headers", () => {
  const responses = [
    badRequest("x"),
    unauthenticated(),
    forbidden(),
    notFound(),
    methodNotAllowed(),
    conflict("x"),
    validationFailed({}),
    internalError("x"),
  ];
  for (const res of responses) {
    assertEquals(res.headers.get("Content-Type"), "application/json");
    assertEquals(res.headers.get("Access-Control-Allow-Origin"), "*");
  }
});
