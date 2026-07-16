// ============================================================================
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
// ============================================================================

import { CORS_HEADERS, corsResponse } from "../_shared/cors.ts";
import { getSupabaseAdmin, requireAdmin } from "../_shared/auth.ts";

function slugify(text: string): string {
  return text
    .toLowerCase()
    .trim()
    .replace(/[\s_]+/g, "-")
    .replace(/[^\w\-]+/g, "")
    .replace(/\-\-+/g, "-")
    .replace(/^-+/, "")
    .replace(/-+$/, "");
}

function computeWordCount(content: string): number {
  const stripped = content.replace(/<[^>]*>/g, "");
  const words = stripped.split(/\s+/).filter((w) => w.length > 0);
  return words.length;
}

interface RouteParts {
  novelId: string | null;
  chapters: boolean;
  chapterId: string | null;
}

function parsePath(pathname: string): RouteParts {
  const parts = pathname.replace(/^\/(admin-novels-chapters|admin\/novels)\/?/, "").split("/");
  return {
    novelId: parts[0] || null,
    chapters: parts[1] === "chapters",
    chapterId: parts[2] || null,
  };
}

Deno.serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;

  if (method === "OPTIONS") {
    return corsResponse();
  }

  const { user, error } = await requireAdmin(req);
  if (error) return error;

  try {
    const { novelId, chapters, chapterId } = parsePath(url.pathname);

    if (chapters) {
      if (!novelId) {
        return new Response(JSON.stringify({ message: "Novel ID is required" }), { headers: CORS_HEADERS, status: 400 });
      }

      const { data: novel } = await getSupabaseAdmin()
        .from("novels")
        .select("id")
        .eq("id", novelId)
        .is("deleted_at", null)
        .single();

      if (!novel) {
        return new Response(JSON.stringify({ message: "Novel not found" }), { headers: CORS_HEADERS, status: 404 });
      }

      switch (method) {
        case "POST":
          return await handleChapterCreate(req, novelId);
        case "PUT":
          return await handleChapterUpdate(req, novelId, chapterId);
        case "DELETE":
          return await handleChapterDelete(novelId, chapterId);
        default:
          return new Response(JSON.stringify({ message: "Method not allowed" }), { headers: CORS_HEADERS, status: 405 });
      }
    } else {
      switch (method) {
        case "POST":
          return await handleNovelCreate(req, user!);
        case "PUT":
          return await handleNovelUpdate(req, novelId);
        case "DELETE":
          return await handleNovelDelete(novelId);
        default:
          return new Response(JSON.stringify({ message: "Method not allowed" }), { headers: CORS_HEADERS, status: 405 });
      }
    }
  } catch (err) {
    console.error("Error:", err);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(err) }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }
});

// ============================================================================
// NOVEL HANDLERS
// ============================================================================

async function handleNovelCreate(req: Request, user: Record<string, unknown>) {
  const body = await req.json();
  const slug = body.slug || slugify(body.title || "");

  const { data: existing } = await getSupabaseAdmin()
    .from("novels")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { slug: ["The slug has already been taken."] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
  }

  const { data: novel, error: insertError } = await getSupabaseAdmin()
    .from("novels")
    .insert({
      user_id: user.id,
      title: body.title,
      slug,
      description: body.description || null,
      cover_image: body.cover_image || null,
      genre: body.genre || null,
      status: body.status || "ongoing",
      is_featured: body.is_featured || false,
    })
    .select()
    .single();

  if (insertError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [insertError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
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
    return new Response(JSON.stringify({ message: "Novel ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const body = await req.json();
  let slug: string | undefined;

  if (!body.slug && body.title) {
    slug = slugify(body.title);
    const { data: existing } = await getSupabaseAdmin()
      .from("novels")
      .select("id")
      .eq("slug", slug)
      .is("deleted_at", null)
      .neq("id", novelId)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ message: "Validation failed", errors: { slug: ["The slug has already been taken."] } }),
        { headers: CORS_HEADERS, status: 422 },
      );
    }
  }

  const updateData: Record<string, unknown> = {};
  if (body.title !== undefined) updateData.title = body.title;
  if (slug !== undefined) updateData.slug = slug;
  if (body.description !== undefined) updateData.description = body.description;
  if (body.cover_image !== undefined) updateData.cover_image = body.cover_image;
  if (body.genre !== undefined) updateData.genre = body.genre;
  if (body.status !== undefined) updateData.status = body.status;
  if (body.is_featured !== undefined) updateData.is_featured = body.is_featured;

  const { error: updateError } = await getSupabaseAdmin()
    .from("novels")
    .update(updateData)
    .eq("id", novelId);

  if (updateError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [updateError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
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
    return new Response(JSON.stringify({ message: "Novel ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const { error } = await getSupabaseAdmin()
    .from("novels")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", novelId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error: error.message }),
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
  const wordCount = computeWordCount(body.content || "");
  const isPublishing = (body.status || "draft") === "published";
  const publishedAt = isPublishing && !body.published_at
    ? new Date().toISOString()
    : body.published_at || null;

  const { data: chapter, error: insertError } = await getSupabaseAdmin()
    .from("chapters")
    .insert({
      novel_id: novelId,
      title: body.title,
      chapter_number: body.chapter_number,
      content: body.content || "",
      word_count: body.word_count ?? wordCount,
      status: body.status || "draft",
      published_at: publishedAt,
    })
    .select()
    .single();

  if (insertError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [insertError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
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
    return new Response(JSON.stringify({ message: "Chapter ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const { data: currentChapter } = await getSupabaseAdmin()
    .from("chapters")
    .select("novel_id, status, content")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!currentChapter) {
    return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
  }

  if (currentChapter.novel_id !== Number(novelId)) {
    return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
  }

  const body = await req.json();

  let wordCount: number | undefined;
  if (body.content !== undefined) {
    wordCount = body.word_count ?? computeWordCount(body.content);
  }

  let publishedAt: string | null | undefined;
  if (body.status === "published" && currentChapter.status !== "published") {
    publishedAt = new Date().toISOString();
  } else if (body.published_at !== undefined) {
    publishedAt = body.published_at;
  }

  const updateData: Record<string, unknown> = {};
  if (body.title !== undefined) updateData.title = body.title;
  if (body.chapter_number !== undefined) updateData.chapter_number = body.chapter_number;
  if (body.content !== undefined) updateData.content = body.content;
  if (wordCount !== undefined) updateData.word_count = wordCount;
  if (body.status !== undefined) updateData.status = body.status;
  if (publishedAt !== undefined) updateData.published_at = publishedAt;

  const { error: updateError } = await getSupabaseAdmin()
    .from("chapters")
    .update(updateData)
    .eq("id", chapterId);

  if (updateError) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [updateError.message] } }),
      { headers: CORS_HEADERS, status: 422 },
    );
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
    return new Response(JSON.stringify({ message: "Chapter ID is required" }), { headers: CORS_HEADERS, status: 400 });
  }

  const { data: chapter } = await getSupabaseAdmin()
    .from("chapters")
    .select("novel_id")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!chapter || chapter.novel_id !== Number(novelId)) {
    return new Response(JSON.stringify({ message: "Not found" }), { headers: CORS_HEADERS, status: 404 });
  }

  const { error } = await getSupabaseAdmin()
    .from("chapters")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", chapterId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Delete failed", error: error.message }),
      { headers: CORS_HEADERS, status: 500 },
    );
  }

  return new Response(null, { headers: CORS_HEADERS, status: 204 });
}
