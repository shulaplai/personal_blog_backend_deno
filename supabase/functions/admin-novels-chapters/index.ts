// Supabase Edge Function: admin-novels-chapters
// Handles:
//   POST/PUT/DELETE /admin/novels
//   POST/PUT/DELETE /admin/novels/{novelId}/chapters
//   POST/PUT/DELETE /admin/novels/{novelId}/chapters/{chapterId}
//
// Business Logic:
// - Novel: slug auto-generation, soft delete
// - Chapter: word_count computation (strip HTML tags, count words)
// - Chapter: auto-set published_at when publishing
// - Chapter: ownership check (chapter.novel_id == novel.id)
// - Soft delete on both novels and chapters

import { CORS_HEADERS } from "../_shared/cors.ts";
import { getSupabaseAdmin } from "../_shared/auth.ts";
import { slugify } from "../_shared/slug.ts";
import {
  badRequest,
  notFound,
  forbidden,
  methodNotAllowed,
  validationFailed,
  conflict,
} from "../_shared/errors.ts";
import {
  novelCreateSchema,
  novelUpdateSchema,
  chapterCreateSchema,
  chapterUpdateSchema,
  formatZodErrors,
} from "../_shared/validation.ts";
import { checkSlugUnique, softDelete } from "../_shared/db.ts";
import { withAdmin } from "../_shared/middleware.ts";

interface RouteParts {
  novelId: string | null;
  chapters: boolean;
  chapterId: string | null;
}

function parsePath(pathname: string): RouteParts {
  const parts = pathname
    .replace(/^\/(admin-novels-chapters|admin\/novels)\/?/, "")
    .split("/");
  return {
    novelId: parts[0] || null,
    chapters: parts[1] === "chapters",
    chapterId: parts[2] || null,
  };
}

function computeWordCount(content: string): number {
  const stripped = content.replace(/<[^>]*>/g, "");
  return stripped.split(/\s+/).filter((w) => w.length > 0).length;
}

Deno.serve(withAdmin(async (req: Request, user: Record<string, unknown>) => {
  const { novelId, chapters, chapterId } = parsePath(new URL(req.url).pathname);
  const method = req.method;

  if (chapters) {
    if (!novelId) {
      return badRequest("Novel ID is required");
    }

    const { data: novel } = await getSupabaseAdmin()
      .from("novels")
      .select("id")
      .eq("id", novelId)
      .is("deleted_at", null)
      .single();

    if (!novel) {
      return notFound("Novel not found");
    }

    switch (method) {
      case "POST":
        return handleChapterCreate(req, novelId);
      case "PUT":
        return handleChapterUpdate(req, novelId, chapterId);
      case "DELETE":
        return handleChapterDelete(novelId, chapterId);
      default:
        return methodNotAllowed();
    }
  } else {
    switch (method) {
      case "POST":
        return handleNovelCreate(req, user);
      case "PUT":
        return handleNovelUpdate(req, novelId);
      case "DELETE":
        return handleNovelDelete(novelId);
      default:
        return methodNotAllowed();
    }
  }
}));

// ============================================================================
// NOVEL HANDLERS
// ============================================================================

async function handleNovelCreate(req: Request, user: Record<string, unknown>) {
  const body = await req.json();
  const parsed = novelCreateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  const slug = data.slug || slugify(data.title);

  if (!(await checkSlugUnique("novels", slug))) {
    return conflict("A novel with this slug already exists.");
  }

  const { data: novel, error: insertError } = await getSupabaseAdmin()
    .from("novels")
    .insert({
      user_id: user.id,
      title: data.title,
      slug,
      description: data.description ?? null,
      cover_image: data.cover_image ?? null,
      genre: data.genre ?? null,
      status: data.status,
      is_featured: data.is_featured,
    })
    .select()
    .single();

  if (insertError) {
    return validationFailed({ db: [insertError.message] });
  }

  const { data: fullNovel } = await getSupabaseAdmin()
    .from("novel_detail_view")
    .select("*")
    .eq("id", novel.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Novel created successfully", data: fullNovel }),
    { headers: CORS_HEADERS, status: 201 },
  );
}

async function handleNovelUpdate(req: Request, novelId: string | null) {
  if (!novelId) {
    return badRequest("Novel ID is required");
  }

  const body = await req.json();
  const parsed = novelUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  let slug: string | undefined;

  if (!data.slug && data.title) {
    slug = slugify(data.title);
    if (!(await checkSlugUnique("novels", slug, novelId))) {
      return conflict("A novel with this slug already exists.");
    }
  }

  const { data: currentNovel } = await getSupabaseAdmin()
    .from("novels")
    .select("id")
    .eq("id", novelId)
    .is("deleted_at", null)
    .single();

  if (!currentNovel) {
    return notFound("Novel not found");
  }

  const updateData: Record<string, unknown> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (slug !== undefined) updateData.slug = slug;
  if (data.description !== undefined) updateData.description = data.description;
  if (data.cover_image !== undefined) updateData.cover_image = data.cover_image;
  if (data.genre !== undefined) updateData.genre = data.genre;
  if (data.status !== undefined) updateData.status = data.status;
  if (data.is_featured !== undefined) updateData.is_featured = data.is_featured;

  const { error: updateError } = await getSupabaseAdmin()
    .from("novels")
    .update(updateData)
    .eq("id", novelId);

  if (updateError) {
    return validationFailed({ db: [updateError.message] });
  }

  const { data: fullNovel } = await getSupabaseAdmin()
    .from("novel_detail_view")
    .select("*")
    .eq("id", novelId)
    .single();

  return new Response(
    JSON.stringify({ message: "Novel updated successfully", data: fullNovel }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

async function handleNovelDelete(novelId: string | null) {
  if (!novelId) {
    return badRequest("Novel ID is required");
  }

  const { error } = await softDelete("novels", novelId);
  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}

// ============================================================================
// CHAPTER HANDLERS
// ============================================================================

async function handleChapterCreate(req: Request, novelId: string) {
  const body = await req.json();
  const parsed = chapterCreateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;
  const wordCount = data.word_count ?? computeWordCount(data.content);
  const isPublishing = data.status === "published";
  const publishedAt =
    isPublishing && !data.published_at
      ? new Date().toISOString()
      : data.published_at ?? null;

  const { data: chapter, error: insertError } = await getSupabaseAdmin()
    .from("chapters")
    .insert({
      novel_id: novelId,
      title: data.title,
      chapter_number: data.chapter_number,
      content: data.content,
      word_count: wordCount,
      status: data.status,
      published_at: publishedAt,
    })
    .select()
    .single();

  if (insertError) {
    return validationFailed({ db: [insertError.message] });
  }

  const { data: fullChapter } = await getSupabaseAdmin()
    .from("chapter_detail_view")
    .select("*")
    .eq("id", chapter.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Chapter created successfully", data: fullChapter }),
    { headers: CORS_HEADERS, status: 201 },
  );
}

async function handleChapterUpdate(
  req: Request,
  novelId: string,
  chapterId: string | null,
) {
  if (!chapterId) {
    return badRequest("Chapter ID is required");
  }

  const { data: currentChapter } = await getSupabaseAdmin()
    .from("chapters")
    .select("novel_id, status")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!currentChapter) {
    return notFound("Chapter not found");
  }

  if (currentChapter.novel_id !== Number(novelId)) {
    return forbidden();
  }

  const body = await req.json();
  const parsed = chapterUpdateSchema.safeParse(body);
  if (!parsed.success) {
    return validationFailed(formatZodErrors(parsed.error));
  }

  const data = parsed.data;

  let wordCount: number | undefined;
  if (data.content !== undefined) {
    wordCount = data.word_count ?? computeWordCount(data.content);
  }

  let publishedAt: string | null | undefined;
  if (data.status === "published" && currentChapter.status !== "published") {
    publishedAt = new Date().toISOString();
  } else if (data.published_at !== undefined) {
    publishedAt = data.published_at;
  }

  const updateData: Record<string, unknown> = {};
  if (data.title !== undefined) updateData.title = data.title;
  if (data.chapter_number !== undefined) updateData.chapter_number = data.chapter_number;
  if (data.content !== undefined) updateData.content = data.content;
  if (wordCount !== undefined) updateData.word_count = wordCount;
  if (data.status !== undefined) updateData.status = data.status;
  if (publishedAt !== undefined) updateData.published_at = publishedAt;

  const { error: updateError } = await getSupabaseAdmin()
    .from("chapters")
    .update(updateData)
    .eq("id", chapterId);

  if (updateError) {
    return validationFailed({ db: [updateError.message] });
  }

  const { data: fullChapter } = await getSupabaseAdmin()
    .from("chapter_detail_view")
    .select("*")
    .eq("id", chapterId)
    .single();

  return new Response(
    JSON.stringify({ message: "Chapter updated successfully", data: fullChapter }),
    { headers: CORS_HEADERS, status: 200 },
  );
}

async function handleChapterDelete(novelId: string, chapterId: string | null) {
  if (!chapterId) {
    return badRequest("Chapter ID is required");
  }

  const { data: chapter } = await getSupabaseAdmin()
    .from("chapters")
    .select("novel_id")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!chapter) {
    return notFound("Chapter not found");
  }

  if (chapter.novel_id !== Number(novelId)) {
    return forbidden();
  }

  const { error } = await softDelete("chapters", chapterId);
  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}
