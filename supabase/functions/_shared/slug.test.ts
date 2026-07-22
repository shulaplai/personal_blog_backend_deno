import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import { slugify } from "./slug.ts";

Deno.test("slugify: lowercases and replaces spaces with hyphens", () => {
  assertEquals(slugify("Hello World"), "hello-world");
});

Deno.test("slugify: trims whitespace", () => {
  assertEquals(slugify("  hello  "), "hello");
});

Deno.test("slugify: replaces underscores with hyphens", () => {
  assertEquals(slugify("hello_world"), "hello-world");
});

Deno.test("slugify: removes special characters", () => {
  assertEquals(slugify("hello!@#world"), "helloworld");
});

Deno.test("slugify: collapses multiple hyphens", () => {
  assertEquals(slugify("hello---world"), "hello-world");
});

Deno.test("slugify: handles Chinese characters (removes them)", () => {
  assertEquals(slugify("你好hello世界world"), "helloworld");
});

Deno.test("slugify: handles empty string", () => {
  assertEquals(slugify(""), "");
});

Deno.test("slugify: handles string with only special chars", () => {
  assertEquals(slugify("!@#$%"), "");
});
