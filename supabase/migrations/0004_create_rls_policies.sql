-- ============================================================================
-- Migration 0004: Row Level Security (RLS) Policies
-- ============================================================================

-- Enable RLS on all content tables
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.post_tag ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.project_technology ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.novels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chapters ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.technologies ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.site_settings ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- USERS TABLE POLICIES
-- ============================================================================

-- Public can read basic user info (id, name) for author attribution
CREATE POLICY "Users are viewable by everyone" ON public.users
    FOR SELECT USING (true);

-- Users can update their own profile
CREATE POLICY "Users can update own profile" ON public.users
    FOR UPDATE USING (auth.uid() = id)
    WITH CHECK (auth.uid() = id);

-- Admin can update any user
CREATE POLICY "Admin can update any user" ON public.users
    FOR UPDATE USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- CATEGORIES TABLE POLICIES
-- ============================================================================

CREATE POLICY "Categories are viewable by everyone" ON public.categories
    FOR SELECT USING (true);

CREATE POLICY "Admin can insert categories" ON public.categories
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "Admin can update categories" ON public.categories
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admin can delete categories" ON public.categories
    FOR DELETE USING (public.is_admin());

-- ============================================================================
-- TAGS TABLE POLICIES
-- ============================================================================

CREATE POLICY "Tags are viewable by everyone" ON public.tags
    FOR SELECT USING (true);

CREATE POLICY "Admin can insert tags" ON public.tags
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "Admin can update tags" ON public.tags
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admin can delete tags" ON public.tags
    FOR DELETE USING (public.is_admin());

-- ============================================================================
-- TECHNOLOGIES TABLE POLICIES
-- ============================================================================

CREATE POLICY "Technologies are viewable by everyone" ON public.technologies
    FOR SELECT USING (true);

CREATE POLICY "Admin can insert technologies" ON public.technologies
    FOR INSERT WITH CHECK (public.is_admin());

CREATE POLICY "Admin can update technologies" ON public.technologies
    FOR UPDATE USING (public.is_admin()) WITH CHECK (public.is_admin());

CREATE POLICY "Admin can delete technologies" ON public.technologies
    FOR DELETE USING (public.is_admin());

-- ============================================================================
-- POSTS TABLE POLICIES
-- ============================================================================

-- Public: only published posts that are not soft-deleted
CREATE POLICY "Public can view published posts" ON public.posts
    FOR SELECT USING (
        status = 'published'
        AND published_at <= NOW()
        AND deleted_at IS NULL
    );

-- Admin: full access (overrides public policy via admin check)
CREATE POLICY "Admin full access posts" ON public.posts
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- POST_TAG PIVOT POLICIES
-- ============================================================================

CREATE POLICY "Post tags are viewable by everyone" ON public.post_tag
    FOR SELECT USING (true);

CREATE POLICY "Admin can manage post tags" ON public.post_tag
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- PROJECTS TABLE POLICIES
-- ============================================================================

CREATE POLICY "Public can view published projects" ON public.projects
    FOR SELECT USING (
        status = 'published'
        AND deleted_at IS NULL
    );

CREATE POLICY "Admin full access projects" ON public.projects
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- PROJECT IMAGES POLICIES
-- ============================================================================

CREATE POLICY "Project images are viewable by everyone" ON public.project_images
    FOR SELECT USING (true);

CREATE POLICY "Admin can manage project images" ON public.project_images
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- PROJECT TECHNOLOGY PIVOT POLICIES
-- ============================================================================

CREATE POLICY "Project technologies are viewable by everyone" ON public.project_technology
    FOR SELECT USING (true);

CREATE POLICY "Admin can manage project technologies" ON public.project_technology
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- NOVELS TABLE POLICIES
-- ============================================================================

-- Public: non-draft novels that are not soft-deleted
CREATE POLICY "Public can view non-draft novels" ON public.novels
    FOR SELECT USING (
        status != 'draft'
        AND deleted_at IS NULL
    );

CREATE POLICY "Admin full access novels" ON public.novels
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- CHAPTERS TABLE POLICIES
-- ============================================================================

-- Public: published chapters belonging to non-draft novels
CREATE POLICY "Public can view published chapters" ON public.chapters
    FOR SELECT USING (
        status = 'published'
        AND deleted_at IS NULL
        AND novel_id IN (
            SELECT id FROM public.novels
            WHERE status != 'draft' AND deleted_at IS NULL
        )
    );

CREATE POLICY "Admin full access chapters" ON public.chapters
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- MEDIA TABLE POLICIES
-- ============================================================================

-- Media is admin-only (not publicly visible directly, served via Storage)
CREATE POLICY "Admin full access media" ON public.media
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- SITE SETTINGS TABLE POLICIES
-- ============================================================================

CREATE POLICY "Site settings are viewable by everyone" ON public.site_settings
    FOR SELECT USING (true);

CREATE POLICY "Admin full access site settings" ON public.site_settings
    FOR ALL USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- ============================================================================
-- STORAGE BUCKET POLICIES
-- These apply to Supabase Storage (storage.objects)
-- ============================================================================

-- Public can read files from the media bucket
CREATE POLICY "Public can view media files" ON storage.objects
    FOR SELECT USING (bucket_id = 'media');

-- Admin can upload files to the media bucket
CREATE POLICY "Admin can upload media files" ON storage.objects
    FOR INSERT WITH CHECK (
        bucket_id = 'media' AND public.is_admin()
    );

-- Admin can update files in the media bucket
CREATE POLICY "Admin can update media files" ON storage.objects
    FOR UPDATE USING (
        bucket_id = 'media' AND public.is_admin()
    );

-- Admin can delete files from the media bucket
CREATE POLICY "Admin can delete media files" ON storage.objects
    FOR DELETE USING (
        bucket_id = 'media' AND public.is_admin()
    );
