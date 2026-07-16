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

import { serve } from "https://deno.land/std@0.177.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const PROJECT_URL = Deno.env.get("PROJECT_URL")!;
const PROJECT_SERVICE_ROLE_KEY = Deno.env.get("PROJECT_SERVICE_ROLE_KEY")!;

const supabase = createClient(PROJECT_URL, PROJECT_SERVICE_ROLE_KEY);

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

// Compute word count by stripping HTML tags and counting words
// Replaces Laravel's: str_word_count(strip_tags($content))
function computeWordCount(content: string): number {
  // Remove HTML tags
  const stripped = content.replace(/<[^>]*>/g, "");
  // Split by whitespace and count non-empty words
  const words = stripped.split(/\s+/).filter((w) => w.length > 0);
  return words.length;
}

interface RouteParts {
  novelId: string | null;
  chapters: boolean;
  chapterId: string | null;
}

function parsePath(pathname: string): RouteParts {
  // Path formats (function-name prefix; legacy /admin/novels also accepted):
  // /admin-novels-chapters
  // /admin-novels-chapters/{novelId}
  // /admin-novels-chapters/{novelId}/chapters
  // /admin-novels-chapters/{novelId}/chapters/{chapterId}
  const parts = pathname.replace(/^\/(admin-novels-chapters|admin\/novels)\/?/, "").split("/");
  const novelId = parts[0] || null;
  const chapters = parts[1] === "chapters";
  const chapterId = parts[2] || null;
  return { novelId, chapters, chapterId };
}

serve(async (req: Request) => {
  const url = new URL(req.url);
  const method = req.method;
  const headers = {
    "Content-Type": "application/json",
    "Access-Control-Allow-Origin": "*",
  };

  if (method === "OPTIONS") {
    return new Response(null, { headers, status: 204 });
  }

  // Authenticate
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers, status: 401 });
  }

  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error: authError } = await supabase.auth.getUser(token);

  if (authError || !user) {
    return new Response(JSON.stringify({ message: "Unauthenticated" }), { headers, status: 401 });
  }

  // Check admin
  const { data: profile } = await supabase.from("users").select("is_admin").eq("id", user.id).single();
  if (!profile?.is_admin) {
    return new Response(JSON.stringify({ message: "Forbidden." }), { headers, status: 403 });
  }

  try {
    const { novelId, chapters, chapterId } = parsePath(url.pathname);

    if (chapters) {
      // ==========================================
      // CHAPTER ENDPOINTS
      // ==========================================
      if (!novelId) {
        return new Response(JSON.stringify({ message: "Novel ID is required" }), { headers, status: 400 });
      }

      // Verify novel exists
      const { data: novel } = await supabase
        .from("novels")
        .select("id")
        .eq("id", novelId)
        .is("deleted_at", null)
        .single();

      if (!novel) {
        return new Response(JSON.stringify({ message: "Novel not found" }), { headers, status: 404 });
      }

      switch (method) {
        case "POST":
          return await handleChapterCreate(req, novelId, headers);
        case "PUT":
          return await handleChapterUpdate(req, novelId, chapterId, headers);
        case "DELETE":
          return await handleChapterDelete(novelId, chapterId, headers);
        default:
          return new Response(JSON.stringify({ message: "Method not allowed" }), { headers, status: 405 });
      }
    } else {
      // ==========================================
      // NOVEL ENDPOINTS
      // ==========================================
      switch (method) {
        case "POST":
          return await handleNovelCreate(req, user, headers);
        case "PUT":
          return await handleNovelUpdate(req, user, novelId, headers);
        case "DELETE":
          return await handleNovelDelete(novelId, headers);
        default:
          return new Response(JSON.stringify({ message: "Method not allowed" }), { headers, status: 405 });
      }
    }
  } catch (error) {
    console.error("Error:", error);
    return new Response(
      JSON.stringify({ message: "Internal server error", error: String(error) }),
      { headers, status: 500 },
    );
  }
});

// ============================================================================
// NOVEL HANDLERS
// ============================================================================

async function handleNovelCreate(req: Request, user: any, headers: Record<string, string>) {
  const body = await req.json();
  const slug = body.slug || slugify(body.title || "");

  const { data: existing } = await supabase
    .from("novels")
    .select("id")
    .eq("slug", slug)
    .is("deleted_at", null)
    .maybeSingle();

  if (existing) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { slug: ["The slug has already been taken."] } }),
      { headers, status: 422 },
    );
  }

  const { data: novel, error } = await supabase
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

  if (error) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [error.message] } }),
      { headers, status: 422 },
    );
  }

  const { data: fullNovel } = await supabase
    .from("novel_detail_view")
    .select("*")
    .eq("id", novel.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Novel created successfully", data: fullNovel }),
    { headers, status: 201 },
  );
}

async function handleNovelUpdate(req: Request, user: any, novelId: string | null, headers: Record<string, string>) {
  if (!novelId) {
    return new Response(JSON.stringify({ message: "Novel ID is required" }), { headers, status: 400 });
  }

  const body = await req.json();
  let slug: string | undefined;

  if (!body.slug && body.title) {
    slug = slugify(body.title);

    const { data: existing } = await supabase
      .from("novels")
      .select("id")
      .eq("slug", slug)
      .is("deleted_at", null)
      .neq("id", novelId)
      .maybeSingle();

    if (existing) {
      return new Response(
        JSON.stringify({ message: "Validation failed", errors: { slug: ["The slug has already been taken."] } }),
        { headers, status: 422 },
      );
    }
  }

  const updateData: Record<string, any> = {};
  if (body.title !== undefined) updateData.title = body.title;
  if (slug !== undefined) updateData.slug = slug;
  if (body.description !== undefined) updateData.description = body.description;
  if (body.cover_image !== undefined) updateData.cover_image = body.cover_image;
  if (body.genre !== undefined) updateData.genre = body.genre;
  if (body.status !== undefined) updateData.status = body.status;
  if (body.is_featured !== undefined) updateData.is_featured = body.is_featured;

  const { error } = await supabase.from("novels").update(updateData).eq("id", novelId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [error.message] } }),
      { headers, status: 422 },
    );
  }

  const { data: fullNovel } = await supabase
    .from("novel_detail_view")
    .select("*")
    .eq("id", novelId)
    .single();

  return new Response(
    JSON.stringify({ message: "Novel updated successfully", data: fullNovel }),
    { headers, status: 200 },
  );
}

async function handleNovelDelete(novelId: string | null, headers: Record<string, string>) {
  if (!novelId) {
    return new Response(JSON.stringify({ message: "Novel ID is required" }), { headers, status: 400 });
  }

  const { error } = await supabase
    .from("novels")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", novelId);

  if (error) {
    return new Response(JSON.stringify({ message: "Delete failed", error: error.message }), { headers, status: 500 });
  }

  return new Response(null, { headers, status: 204 });
}

// ============================================================================
// CHAPTER HANDLERS
// ============================================================================

async function handleChapterCreate(req: Request, novelId: string, headers: Record<string, string>) {
  const body = await req.json();

  // Compute word count from content (strip HTML tags)
  const wordCount = computeWordCount(body.content || "");

  // Set published_at if publishing
  const isPublishing = (body.status || "draft") === "published";
  const publishedAt = isPublishing && !body.published_at
    ? new Date().toISOString()
    : body.published_at || null;

  const { data: chapter, error } = await supabase
    .from("chapters")
    .insert({
      novel_id: novelId,
      title: body.title,
      chapter_number: body.chapter_number,
      content: body.content || "",
      word_count: body.word_count ?? wordCount, // Use provided or computed
      status: body.status || "draft",
      published_at: publishedAt,
    })
    .select()
    .single();

  if (error) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [error.message] } }),
      { headers, status: 422 },
    );
  }

  const { data: fullChapter } = await supabase
    .from("chapter_detail_view")
    .select("*")
    .eq("id", chapter.id)
    .single();

  return new Response(
    JSON.stringify({ message: "Chapter created successfully", data: fullChapter }),
    { headers, status: 201 },
  );
}

async function handleChapterUpdate(
  req: Request,
  novelId: string,
  chapterId: string | null,
  headers: Record<string, string>,
) {
  if (!chapterId) {
    return new Response(JSON.stringify({ message: "Chapter ID is required" }), { headers, status: 400 });
  }

  // Ownership check: ensure chapter belongs to novel
  const { data: currentChapter } = await supabase
    .from("chapters")
    .select("novel_id, status, content")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!currentChapter) {
    return new Response(JSON.stringify({ message: "Not found" }), { headers, status: 404 });
  }

  if (currentChapter.novel_id !== Number(novelId)) {
    return new Response(JSON.stringify({ message: "Not found" }), { headers, status: 404 });
  }

  const body = await req.json();

  // Compute word count if content changed
  let wordCount: number | undefined;
  if (body.content !== undefined) {
    wordCount = body.word_count ?? computeWordCount(body.content);
  }

  // Set published_at if transitioning from non-published to published
  let publishedAt: string | null | undefined;
  if (body.status === "published" && currentChapter.status !== "published") {
    publishedAt = new Date().toISOString();
  } else if (body.published_at !== undefined) {
    publishedAt = body.published_at;
  }

  const updateData: Record<string, any> = {};
  if (body.title !== undefined) updateData.title = body.title;
  if (body.chapter_number !== undefined) updateData.chapter_number = body.chapter_number;
  if (body.content !== undefined) updateData.content = body.content;
  if (wordCount !== undefined) updateData.word_count = wordCount;
  if (body.status !== undefined) updateData.status = body.status;
  if (publishedAt !== undefined) updateData.published_at = publishedAt;

  const { error } = await supabase.from("chapters").update(updateData).eq("id", chapterId);

  if (error) {
    return new Response(
      JSON.stringify({ message: "Validation failed", errors: { db: [error.message] } }),
      { headers, status: 422 },
    );
  }

  const { data: fullChapter } = await supabase
    .from("chapter_detail_view")
    .select("*")
    .eq("id", chapterId)
    .single();

  return new Response(
    JSON.stringify({ message: "Chapter updated successfully", data: fullChapter }),
    { headers, status: 200 },
  );
}

async function handleChapterDelete(novelId: string, chapterId: string | null, headers: Record<string, string>) {
  if (!chapterId) {
    return new Response(JSON.stringify({ message: "Chapter ID is required" }), { headers, status: 400 });
  }

  // Ownership check
  const { data: chapter } = await supabase
    .from("chapters")
    .select("novel_id")
    .eq("id", chapterId)
    .is("deleted_at", null)
    .single();

  if (!chapter || chapter.novel_id !== Number(novelId)) {
    return new Response(JSON.stringify({ message: "Not found" }), { headers, status: 404 });
  }

  const { error } = await supabase
    .from("chapters")
    .update({ deleted_at: new Date().toISOString() })
    .eq("id", chapterId);

  if (error) {
    return new Response(JSON.stringify({ message: "Delete failed", error: error.message }), { headers, status: 500 });
  }

  return new Response(null, { headers, status: 204 });
}
