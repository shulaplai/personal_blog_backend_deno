// Zod validation schemas for all admin write endpoints.
// Each create schema uses .default() for optional fields (?? semantics, not ||).
// Update schemas have all fields optional.

import { z, ZodError } from "zod";

// --- Helpers ---

export function formatZodErrors(error: ZodError): Record<string, string[]> {
  const errors: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const path = issue.path.join(".") || "_root";
    if (!errors[path]) errors[path] = [];
    errors[path].push(issue.message);
  }
  return errors;
}

// --- Posts ---

export const postCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  slug: z.string().optional(),
  category_id: z.number().int().positive().nullable().optional(),
  excerpt: z.string().nullable().optional(),
  content: z.string().default(""),
  cover_image: z.string().nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  is_featured: z.boolean().default(false),
  published_at: z.string().nullable().optional(),
  tags: z.array(z.number().int().positive()).optional(),
});

export const postUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  slug: z.string().optional(),
  category_id: z.number().int().positive().nullable().optional(),
  excerpt: z.string().nullable().optional(),
  content: z.string().optional(),
  cover_image: z.string().nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  is_featured: z.boolean().optional(),
  published_at: z.string().nullable().optional(),
  tags: z.array(z.number().int().positive()).optional(),
});

// --- Projects ---

export const projectCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  slug: z.string().optional(),
  short_description: z.string().nullable().optional(),
  content: z.string().nullable().optional(),
  cover_image: z.string().nullable().optional(),
  project_url: z.string().nullable().optional(),
  github_url: z.string().nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).default("draft"),
  is_featured: z.boolean().default(false),
  sort_order: z.number().int().default(0),
  completed_at: z.string().nullable().optional(),
  technologies: z.array(z.number().int().positive()).optional(),
});

export const projectUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  slug: z.string().optional(),
  short_description: z.string().nullable().optional(),
  content: z.string().nullable().optional(),
  cover_image: z.string().nullable().optional(),
  project_url: z.string().nullable().optional(),
  github_url: z.string().nullable().optional(),
  status: z.enum(["draft", "published", "archived"]).optional(),
  is_featured: z.boolean().optional(),
  sort_order: z.number().int().optional(),
  completed_at: z.string().nullable().optional(),
  technologies: z.array(z.number().int().positive()).optional(),
});

// --- Novels ---

export const novelCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  slug: z.string().optional(),
  description: z.string().nullable().optional(),
  cover_image: z.string().nullable().optional(),
  genre: z.string().nullable().optional(),
  status: z.enum(["ongoing", "completed", "hiatus", "draft"]).default("ongoing"),
  is_featured: z.boolean().default(false),
});

export const novelUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  slug: z.string().optional(),
  description: z.string().nullable().optional(),
  cover_image: z.string().nullable().optional(),
  genre: z.string().nullable().optional(),
  status: z.enum(["ongoing", "completed", "hiatus", "draft"]).optional(),
  is_featured: z.boolean().optional(),
});

// --- Chapters ---

export const chapterCreateSchema = z.object({
  title: z.string().min(1, "Title is required"),
  chapter_number: z.number().int().positive("Chapter number must be positive"),
  content: z.string().default(""),
  word_count: z.number().int().optional(),
  status: z.enum(["draft", "published"]).default("draft"),
  published_at: z.string().nullable().optional(),
});

export const chapterUpdateSchema = z.object({
  title: z.string().min(1).optional(),
  chapter_number: z.number().int().positive().optional(),
  content: z.string().optional(),
  word_count: z.number().int().optional(),
  status: z.enum(["draft", "published"]).optional(),
  published_at: z.string().nullable().optional(),
});

// --- Settings ---

export const settingsUpdateSchema = z.object({
  settings: z
    .array(
      z.object({
        key: z.string().min(1, "Setting key is required"),
        value: z.unknown(),
        type: z.string().default("string"),
      })
    )
    .min(1, "At least one setting is required"),
});
