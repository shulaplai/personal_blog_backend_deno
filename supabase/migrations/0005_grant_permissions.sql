-- ============================================================================
-- Migration 0005: Grant API Permissions
-- PostgREST requires explicit GRANTs for anon and authenticated roles
-- to access tables, views, and functions.
-- ============================================================================

-- ============================================================================
-- GRANT SELECT on all tables for anon + authenticated
-- RLS policies handle row-level filtering
-- ============================================================================

GRANT SELECT ON public.users TO anon, authenticated;
GRANT SELECT ON public.categories TO anon, authenticated;
GRANT SELECT ON public.tags TO anon, authenticated;
GRANT SELECT ON public.posts TO anon, authenticated;
GRANT SELECT ON public.post_tag TO anon, authenticated;
GRANT SELECT ON public.projects TO anon, authenticated;
GRANT SELECT ON public.project_images TO anon, authenticated;
GRANT SELECT ON public.project_technology TO anon, authenticated;
GRANT SELECT ON public.novels TO anon, authenticated;
GRANT SELECT ON public.chapters TO anon, authenticated;
GRANT SELECT ON public.technologies TO anon, authenticated;
GRANT SELECT ON public.media TO anon, authenticated;
GRANT SELECT ON public.site_settings TO anon, authenticated;

-- ============================================================================
-- GRANT INSERT/UPDATE/DELETE on tables for authenticated (admin-only via RLS)
-- The is_admin() function in RLS ensures only admins can actually write
-- ============================================================================

-- Users
GRANT UPDATE ON public.users TO authenticated;

-- Categories
GRANT INSERT, UPDATE, DELETE ON public.categories TO authenticated;

-- Tags
GRANT INSERT, UPDATE, DELETE ON public.tags TO authenticated;

-- Technologies
GRANT INSERT, UPDATE, DELETE ON public.technologies TO authenticated;

-- Posts
GRANT INSERT, UPDATE, DELETE ON public.posts TO authenticated;

-- Post pivot
GRANT INSERT, UPDATE, DELETE ON public.post_tag TO authenticated;

-- Projects
GRANT INSERT, UPDATE, DELETE ON public.projects TO authenticated;

-- Project images
GRANT INSERT, UPDATE, DELETE ON public.project_images TO authenticated;

-- Project technology pivot
GRANT INSERT, UPDATE, DELETE ON public.project_technology TO authenticated;

-- Novels
GRANT INSERT, UPDATE, DELETE ON public.novels TO authenticated;

-- Chapters
GRANT INSERT, UPDATE, DELETE ON public.chapters TO authenticated;

-- Media
GRANT INSERT, UPDATE, DELETE ON public.media TO authenticated;

-- Site settings
GRANT INSERT, UPDATE, DELETE ON public.site_settings TO authenticated;

-- ============================================================================
-- GRANT SELECT on all views
-- ============================================================================

GRANT SELECT ON public.post_list_view TO anon, authenticated;
GRANT SELECT ON public.post_detail_view TO anon, authenticated;
GRANT SELECT ON public.project_list_view TO anon, authenticated;
GRANT SELECT ON public.project_detail_view TO anon, authenticated;
GRANT SELECT ON public.novel_list_view TO anon, authenticated;
GRANT SELECT ON public.novel_detail_view TO anon, authenticated;
GRANT SELECT ON public.chapter_list_view TO anon, authenticated;
GRANT SELECT ON public.chapter_detail_view TO anon, authenticated;
GRANT SELECT ON public.category_view TO anon, authenticated;
GRANT SELECT ON public.tag_view TO anon, authenticated;
GRANT SELECT ON public.technology_view TO anon, authenticated;
GRANT SELECT ON public.media_view TO anon, authenticated;
GRANT SELECT ON public.dashboard_stats_view TO anon, authenticated;
