import { assert, assertFalse } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  postCreateSchema,
  postUpdateSchema,
  projectCreateSchema,
  novelCreateSchema,
  chapterCreateSchema,
  settingsUpdateSchema,
  formatZodErrors,
} from "./validation.ts";

// --- Posts ---

Deno.test("postCreateSchema: valid minimal post passes", () => {
  const result = postCreateSchema.safeParse({ title: "Hello World" });
  assert(result.success);
  if (result.success) {
    assert(result.data.status === "draft");
    assert(result.data.is_featured === false);
    assert(result.data.content === "");
  }
});

Deno.test("postCreateSchema: rejects empty title", () => {
  const result = postCreateSchema.safeParse({ title: "" });
  assertFalse(result.success);
});

Deno.test("postCreateSchema: rejects missing title", () => {
  const result = postCreateSchema.safeParse({});
  assertFalse(result.success);
});

Deno.test("postCreateSchema: rejects invalid status", () => {
  const result = postCreateSchema.safeParse({ title: "Test", status: "invalid" });
  assertFalse(result.success);
});

Deno.test("postUpdateSchema: empty body is valid (all fields optional)", () => {
  const result = postUpdateSchema.safeParse({});
  assert(result.success);
});

// --- Projects ---

Deno.test("projectCreateSchema: valid minimal project passes", () => {
  const result = projectCreateSchema.safeParse({ title: "My Project" });
  assert(result.success);
  if (result.success) {
    assert(result.data.sort_order === 0);
  }
});

// --- Novels ---

Deno.test("novelCreateSchema: valid novel passes with default status", () => {
  const result = novelCreateSchema.safeParse({ title: "My Novel" });
  assert(result.success);
  if (result.success) {
    assert(result.data.status === "ongoing");
  }
});

// --- Chapters ---

Deno.test("chapterCreateSchema: valid chapter passes", () => {
  const result = chapterCreateSchema.safeParse({
    title: "Chapter 1",
    chapter_number: 1,
  });
  assert(result.success);
});

Deno.test("chapterCreateSchema: rejects negative chapter_number", () => {
  const result = chapterCreateSchema.safeParse({
    title: "Chapter 1",
    chapter_number: -1,
  });
  assertFalse(result.success);
});

// --- Settings ---

Deno.test("settingsUpdateSchema: valid settings pass", () => {
  const result = settingsUpdateSchema.safeParse({
    settings: [{ key: "site_name", value: "My Blog" }],
  });
  assert(result.success);
});

Deno.test("settingsUpdateSchema: rejects empty array", () => {
  const result = settingsUpdateSchema.safeParse({ settings: [] });
  assertFalse(result.success);
});

Deno.test("settingsUpdateSchema: rejects missing key", () => {
  const result = settingsUpdateSchema.safeParse({
    settings: [{ value: "no key" }],
  });
  assertFalse(result.success);
});

// --- formatZodErrors ---

Deno.test("formatZodErrors: formats path-based errors", () => {
  const result = postCreateSchema.safeParse({ title: "" });
  assertFalse(result.success);
  if (!result.success) {
    const formatted = formatZodErrors(result.error);
    assert("title" in formatted);
  }
});
