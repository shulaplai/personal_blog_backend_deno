-- ============================================================================
-- Grant permissions to service_role
--
-- Edge Functions use the SUPABASE_SERVICE_ROLE_KEY client for all DB access.
-- service_role bypasses RLS but still requires table-level GRANTs, which
-- 0005 only gave to anon/authenticated. Without these, every Edge Function
-- query fails with 42501 (permission denied) — admin checks return 403 and
-- auth/me falls back to the unenriched GoTrue user.
-- ============================================================================

GRANT USAGE ON SCHEMA public TO service_role;

GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO service_role;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO service_role;

-- Views (SELECT only)
GRANT SELECT ON public.category_view TO service_role;
GRANT SELECT ON public.tag_view TO service_role;
GRANT SELECT ON public.technology_view TO service_role;
GRANT SELECT ON public.post_list_view TO service_role;
GRANT SELECT ON public.post_detail_view TO service_role;
GRANT SELECT ON public.project_list_view TO service_role;
GRANT SELECT ON public.project_detail_view TO service_role;
GRANT SELECT ON public.novel_list_view TO service_role;
GRANT SELECT ON public.novel_detail_view TO service_role;
GRANT SELECT ON public.chapter_list_view TO service_role;
GRANT SELECT ON public.chapter_detail_view TO service_role;
GRANT SELECT ON public.media_view TO service_role;
GRANT SELECT ON public.dashboard_stats_view TO service_role;

-- Future tables/sequences created by postgres get the same grants
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
    GRANT USAGE, SELECT ON SEQUENCES TO service_role;
