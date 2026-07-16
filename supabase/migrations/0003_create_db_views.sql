-- ============================================================================
-- Migration 0003: Database Views and RPC Functions
-- These views replace Laravel API Resource classes and provide pre-joined,
-- pre-filtered data in the exact shape the frontend expects.
-- PostgREST queries views directly — no edge functions needed for reads.
-- ============================================================================

-- ============================================================================
-- HEALTH CHECK
-- ============================================================================

CREATE OR REPLACE FUNCTION public.health_check()
RETURNS JSON AS $$
BEGIN
    RETURN '{"status": "ok"}'::JSON;
END;
$$ LANGUAGE plpgsql;

-- ============================================================================
-- VIEW COUNT INCREMENT RPC FUNCTIONS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.increment_post_view(post_slug TEXT)
RETURNS void AS $$
BEGIN
    UPDATE public.posts
    SET view_count = view_count + 1
    WHERE slug = post_slug AND deleted_at IS NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.increment_novel_view(novel_slug TEXT)
RETURNS void AS $$
BEGIN
    UPDATE public.novels
    SET view_count = view_count + 1
    WHERE slug = novel_slug AND deleted_at IS NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.increment_chapter_view(novel_slug TEXT, chapter_num INTEGER)
RETURNS void AS $$
BEGIN
    UPDATE public.chapters
    SET view_count = view_count + 1
    WHERE novel_id = (SELECT id FROM public.novels WHERE slug = novel_slug AND deleted_at IS NULL LIMIT 1)
      AND chapter_number = chapter_num
      AND deleted_at IS NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- CATEGORY VIEW
-- Matches CategoryResource: id, name, slug, description, sort_order, posts_count, created_at
-- ============================================================================

CREATE OR REPLACE VIEW public.category_view AS
SELECT
    c.id,
    c.name,
    c.slug,
    c.description,
    c.sort_order,
    (SELECT COUNT(*) FROM public.posts p WHERE p.category_id = c.id AND p.deleted_at IS NULL AND p.status = 'published') AS posts_count,
    c.created_at
FROM public.categories c;

-- ============================================================================
-- TAG VIEW
-- Matches TagResource: id, name, slug, posts_count
-- ============================================================================

CREATE OR REPLACE VIEW public.tag_view AS
SELECT
    t.id,
    t.name,
    t.slug,
    (SELECT COUNT(*) FROM public.post_tag pt
     INNER JOIN public.posts p ON p.id = pt.post_id AND p.deleted_at IS NULL AND p.status = 'published'
     WHERE pt.tag_id = t.id) AS posts_count
FROM public.tags t;

-- ============================================================================
-- TECHNOLOGY VIEW
-- Matches TechnologyResource: id, name, slug, icon_class
-- ============================================================================

CREATE OR REPLACE VIEW public.technology_view AS
SELECT
    id,
    name,
    slug,
    icon_class
FROM public.technologies;

-- ============================================================================
-- POST LIST VIEW
-- Matches PostListResource: everything except `content` and `updated_at`
-- Nested: category (object), tags (array), author {id, name}
-- ============================================================================

CREATE OR REPLACE VIEW public.post_list_view AS
SELECT
    p.id,
    p.title,
    p.slug,
    p.excerpt,
    p.cover_image,
    p.status,
    p.is_featured,
    p.view_count,
    p.published_at,
    p.created_at,
    p.user_id,
    p.category_id,
    -- Category as JSON object
    CASE WHEN c.id IS NOT NULL THEN
        json_build_object(
            'id', c.id,
            'name', c.name,
            'slug', c.slug,
            'description', c.description,
            'sort_order', c.sort_order,
            'posts_count', (SELECT COUNT(*) FROM public.posts WHERE category_id = c.id AND deleted_at IS NULL AND status = 'published'),
            'created_at', c.created_at
        )
    ELSE NULL END AS category,
    -- Tags as JSON array
    COALESCE((
        SELECT json_agg(tag_data ORDER BY tag_data->>'name')
        FROM (
            SELECT json_build_object(
                'id', t.id,
                'name', t.name,
                'slug', t.slug,
                'posts_count', (SELECT COUNT(*) FROM public.post_tag WHERE tag_id = t.id)
            ) AS tag_data
            FROM public.tags t
            INNER JOIN public.post_tag pt ON pt.tag_id = t.id
            WHERE pt.post_id = p.id
        ) sub
    ), '[]'::JSON) AS tags,
    -- Author as JSON object
    json_build_object(
        'id', u.id,
        'name', u.name
    ) AS author
FROM public.posts p
LEFT JOIN public.categories c ON c.id = p.category_id
LEFT JOIN public.users u ON u.id = p.user_id
WHERE p.deleted_at IS NULL;

-- ============================================================================
-- POST DETAIL VIEW
-- Matches PostResource: includes `content` and `updated_at`
-- ============================================================================

CREATE OR REPLACE VIEW public.post_detail_view AS
SELECT
    p.id,
    p.title,
    p.slug,
    p.excerpt,
    p.cover_image,
    p.status,
    p.is_featured,
    p.view_count,
    p.published_at,
    p.created_at,
    p.updated_at,
    p.content,
    p.user_id,
    p.category_id,
    -- Category as JSON object
    CASE WHEN c.id IS NOT NULL THEN
        json_build_object(
            'id', c.id,
            'name', c.name,
            'slug', c.slug,
            'description', c.description,
            'sort_order', c.sort_order,
            'posts_count', (SELECT COUNT(*) FROM public.posts WHERE category_id = c.id AND deleted_at IS NULL AND status = 'published'),
            'created_at', c.created_at
        )
    ELSE NULL END AS category,
    -- Tags as JSON array
    COALESCE((
        SELECT json_agg(tag_data ORDER BY tag_data->>'name')
        FROM (
            SELECT json_build_object(
                'id', t.id,
                'name', t.name,
                'slug', t.slug,
                'posts_count', (SELECT COUNT(*) FROM public.post_tag WHERE tag_id = t.id)
            ) AS tag_data
            FROM public.tags t
            INNER JOIN public.post_tag pt ON pt.tag_id = t.id
            WHERE pt.post_id = p.id
        ) sub
    ), '[]'::JSON) AS tags,
    -- Author as JSON object
    json_build_object(
        'id', u.id,
        'name', u.name
    ) AS author
FROM public.posts p
LEFT JOIN public.categories c ON c.id = p.category_id
LEFT JOIN public.users u ON u.id = p.user_id
WHERE p.deleted_at IS NULL;

-- ============================================================================
-- PROJECT LIST VIEW
-- Matches ProjectListResource: no `content`, no `images` array
-- Has: technologies (JSON array), images_count
-- ============================================================================

CREATE OR REPLACE VIEW public.project_list_view AS
SELECT
    p.id,
    p.title,
    p.slug,
    p.short_description,
    p.cover_image,
    p.project_url,
    p.github_url,
    p.status,
    p.is_featured,
    p.sort_order,
    p.completed_at,
    p.created_at,
    p.user_id,
    -- Technologies as JSON array
    COALESCE((
        SELECT json_agg(tech_data ORDER BY tech_data->>'name')
        FROM (
            SELECT json_build_object(
                'id', t.id,
                'name', t.name,
                'slug', t.slug,
                'icon_class', t.icon_class
            ) AS tech_data
            FROM public.technologies t
            INNER JOIN public.project_technology pt ON pt.technology_id = t.id
            WHERE pt.project_id = p.id
        ) sub
    ), '[]'::JSON) AS technologies,
    -- Image count
    (SELECT COUNT(*) FROM public.project_images WHERE project_id = p.id) AS images_count
FROM public.projects p
WHERE p.deleted_at IS NULL;

-- ============================================================================
-- PROJECT DETAIL VIEW
-- Matches ProjectResource: includes `content`, full `images` array
-- ============================================================================

CREATE OR REPLACE VIEW public.project_detail_view AS
SELECT
    p.id,
    p.title,
    p.slug,
    p.short_description,
    p.cover_image,
    p.project_url,
    p.github_url,
    p.status,
    p.is_featured,
    p.sort_order,
    p.completed_at,
    p.created_at,
    p.content,
    p.user_id,
    -- Technologies as JSON array
    COALESCE((
        SELECT json_agg(tech_data ORDER BY tech_data->>'name')
        FROM (
            SELECT json_build_object(
                'id', t.id,
                'name', t.name,
                'slug', t.slug,
                'icon_class', t.icon_class
            ) AS tech_data
            FROM public.technologies t
            INNER JOIN public.project_technology pt ON pt.technology_id = t.id
            WHERE pt.project_id = p.id
        ) sub
    ), '[]'::JSON) AS technologies,
    -- Images as JSON array (sorted by sort_order)
    COALESCE((
        SELECT json_agg(img_data ORDER BY img_data->>'sort_order')
        FROM (
            SELECT json_build_object(
                'id', pi.id,
                'image_path', pi.image_path,
                'caption', pi.caption,
                'sort_order', pi.sort_order
            ) AS img_data
            FROM public.project_images pi
            WHERE pi.project_id = p.id
        ) sub
    ), '[]'::JSON) AS images
FROM public.projects p
WHERE p.deleted_at IS NULL;

-- ============================================================================
-- NOVEL LIST VIEW
-- Matches NovelListResource: description truncated to 200 chars, no chapters array
-- Includes: author, chapters_count, latest_chapter
-- ============================================================================

CREATE OR REPLACE VIEW public.novel_list_view AS
SELECT
    n.id,
    n.title,
    n.slug,
    LEFT(n.description, 200) AS description,
    n.cover_image,
    n.genre,
    n.status,
    n.is_featured,
    n.view_count,
    n.created_at,
    n.user_id,
    -- Author
    json_build_object('id', u.id, 'name', u.name) AS author,
    -- Chapters count
    (SELECT COUNT(*) FROM public.chapters WHERE novel_id = n.id AND deleted_at IS NULL) AS chapters_count,
    -- Latest published chapter (one row)
    (SELECT json_build_object(
        'id', ch.id,
        'title', ch.title,
        'chapter_number', ch.chapter_number,
        'published_at', ch.published_at
    )
     FROM public.chapters ch
     WHERE ch.novel_id = n.id
       AND ch.status = 'published'
       AND ch.deleted_at IS NULL
     ORDER BY ch.chapter_number DESC
     LIMIT 1
    ) AS latest_chapter
FROM public.novels n
LEFT JOIN public.users u ON u.id = n.user_id
WHERE n.deleted_at IS NULL;

-- ============================================================================
-- NOVEL DETAIL VIEW
-- Matches NovelResource: full description, full chapters array
-- ============================================================================

CREATE OR REPLACE VIEW public.novel_detail_view AS
SELECT
    n.id,
    n.title,
    n.slug,
    n.description,
    n.cover_image,
    n.genre,
    n.status,
    n.is_featured,
    n.view_count,
    n.created_at,
    n.user_id,
    -- Author
    json_build_object('id', u.id, 'name', u.name) AS author,
    -- Chapters count
    (SELECT COUNT(*) FROM public.chapters WHERE novel_id = n.id AND deleted_at IS NULL) AS chapters_count,
    -- Latest published chapter
    (SELECT json_build_object(
        'id', ch.id,
        'title', ch.title,
        'chapter_number', ch.chapter_number,
        'published_at', ch.published_at
    )
     FROM public.chapters ch
     WHERE ch.novel_id = n.id
       AND ch.status = 'published'
       AND ch.deleted_at IS NULL
     ORDER BY ch.chapter_number DESC
     LIMIT 1
    ) AS latest_chapter,
    -- All published chapters (sorted by chapter_number)
    COALESCE((
        SELECT json_agg(ch_data ORDER BY (ch_data->>'chapter_number')::INT)
        FROM (
            SELECT json_build_object(
                'id', ch2.id,
                'novel_id', ch2.novel_id,
                'title', ch2.title,
                'chapter_number', ch2.chapter_number,
                'word_count', ch2.word_count,
                'status', ch2.status,
                'view_count', ch2.view_count,
                'published_at', ch2.published_at,
                'created_at', ch2.created_at
            ) AS ch_data
            FROM public.chapters ch2
            WHERE ch2.novel_id = n.id
              AND ch2.deleted_at IS NULL
        ) sub
    ), '[]'::JSON) AS chapters
FROM public.novels n
LEFT JOIN public.users u ON u.id = n.user_id
WHERE n.deleted_at IS NULL;

-- ============================================================================
-- CHAPTER LIST VIEW
-- Matches ChapterResource: no `content` field
-- ============================================================================

CREATE OR REPLACE VIEW public.chapter_list_view AS
SELECT
    id,
    novel_id,
    title,
    chapter_number,
    word_count,
    status,
    view_count,
    published_at,
    created_at
FROM public.chapters
WHERE deleted_at IS NULL;

-- ============================================================================
-- CHAPTER DETAIL VIEW
-- Matches ChapterDetailResource: includes `content` field
-- ============================================================================

CREATE OR REPLACE VIEW public.chapter_detail_view AS
SELECT
    id,
    novel_id,
    title,
    chapter_number,
    word_count,
    status,
    view_count,
    published_at,
    created_at,
    content
FROM public.chapters
WHERE deleted_at IS NULL;

-- ============================================================================
-- MEDIA VIEW
-- Matches MediaResource with uploader info
-- ============================================================================

CREATE OR REPLACE VIEW public.media_view AS
SELECT
    m.id,
    m.filename,
    m.path,
    m.mime_type,
    m.size,
    m.alt_text,
    m.created_at,
    m.user_id,
    json_build_object('id', u.id, 'name', u.name) AS uploader
FROM public.media m
LEFT JOIN public.users u ON u.id = m.user_id;

-- ============================================================================
-- DASHBOARD STATS VIEW
-- Matches DashboardController@index: 5 aggregate queries in one
-- ============================================================================

CREATE OR REPLACE VIEW public.dashboard_stats_view AS
SELECT
    (SELECT json_build_object(
        'total', COUNT(*),
        'published', COUNT(*) FILTER (WHERE status = 'published'),
        'draft', COUNT(*) FILTER (WHERE status = 'draft'),
        'archived', COUNT(*) FILTER (WHERE status = 'archived')
    ) FROM public.posts WHERE deleted_at IS NULL) AS posts,
    (SELECT json_build_object(
        'total', COUNT(*),
        'published', COUNT(*) FILTER (WHERE status = 'published'),
        'draft', COUNT(*) FILTER (WHERE status = 'draft'),
        'archived', COUNT(*) FILTER (WHERE status = 'archived')
    ) FROM public.projects WHERE deleted_at IS NULL) AS projects,
    (SELECT json_build_object(
        'total', COUNT(*),
        'ongoing', COUNT(*) FILTER (WHERE status = 'ongoing'),
        'completed', COUNT(*) FILTER (WHERE status = 'completed'),
        'hiatus', COUNT(*) FILTER (WHERE status = 'hiatus'),
        'draft', COUNT(*) FILTER (WHERE status = 'draft')
    ) FROM public.novels WHERE deleted_at IS NULL) AS novels,
    (SELECT json_build_object(
        'total', COUNT(*),
        'published', COUNT(*) FILTER (WHERE status = 'published'),
        'draft', COUNT(*) FILTER (WHERE status = 'draft')
    ) FROM public.chapters WHERE deleted_at IS NULL) AS chapters,
    (SELECT json_build_object('total', COUNT(*)) FROM public.media) AS media;

-- ============================================================================
-- FILTER FUNCTIONS (for public post filtering by category/tag slug)
-- ============================================================================

-- Filter posts by category slug
CREATE OR REPLACE FUNCTION public.filter_posts_by_category(cat_slug TEXT)
RETURNS SETOF public.post_list_view AS $$
BEGIN
    RETURN QUERY
    SELECT v.*
    FROM public.post_list_view v
    WHERE v.category->>'slug' = cat_slug
      AND v.status = 'published'
    ORDER BY v.published_at DESC NULLS LAST;
END;
$$ LANGUAGE plpgsql STABLE;

-- Filter posts by tag slug
CREATE OR REPLACE FUNCTION public.filter_posts_by_tag(tag_slug TEXT)
RETURNS SETOF public.post_list_view AS $$
BEGIN
    RETURN QUERY
    SELECT v.*
    FROM public.post_list_view v
    WHERE v.status = 'published'
      AND EXISTS (
        SELECT 1 FROM json_array_elements(v.tags) AS tag
        WHERE tag->>'slug' = tag_slug
      )
    ORDER BY v.published_at DESC NULLS LAST;
END;
$$ LANGUAGE plpgsql STABLE;

-- Filter novels by genre
CREATE OR REPLACE FUNCTION public.filter_novels_by_genre(genre_filter TEXT)
RETURNS SETOF public.novel_list_view AS $$
BEGIN
    RETURN QUERY
    SELECT v.*
    FROM public.novel_list_view v
    WHERE v.genre = genre_filter
    ORDER BY v.created_at DESC;
END;
$$ LANGUAGE plpgsql STABLE;

-- ============================================================================
-- SET SECURITY INVOKER ON ALL VIEWS
-- This ensures RLS policies on underlying tables apply when views are
-- queried via PostgREST. Without this, views run as the owner (postgres)
-- and bypass RLS entirely.
-- ============================================================================

ALTER VIEW public.post_list_view SET (security_invoker = true);
ALTER VIEW public.post_detail_view SET (security_invoker = true);
ALTER VIEW public.project_list_view SET (security_invoker = true);
ALTER VIEW public.project_detail_view SET (security_invoker = true);
ALTER VIEW public.novel_list_view SET (security_invoker = true);
ALTER VIEW public.novel_detail_view SET (security_invoker = true);
ALTER VIEW public.chapter_list_view SET (security_invoker = true);
ALTER VIEW public.chapter_detail_view SET (security_invoker = true);
ALTER VIEW public.category_view SET (security_invoker = true);
ALTER VIEW public.tag_view SET (security_invoker = true);
ALTER VIEW public.technology_view SET (security_invoker = true);
ALTER VIEW public.media_view SET (security_invoker = true);
ALTER VIEW public.dashboard_stats_view SET (security_invoker = true);

-- ============================================================================
-- GRANT EXECUTE ON RPC FUNCTIONS TO ANON ROLE
-- PostgREST exposes these at /rest/v1/rpc/function_name
-- ============================================================================

GRANT EXECUTE ON FUNCTION public.health_check TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_post_view TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_novel_view TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.increment_chapter_view TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.filter_posts_by_category TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.filter_posts_by_tag TO anon, authenticated;
GRANT EXECUTE ON FUNCTION public.filter_novels_by_genre TO anon, authenticated;
