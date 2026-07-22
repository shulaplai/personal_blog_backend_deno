-- ============================================================================
-- Seed Data
-- Ported from Laravel seeders: CategorySeeder, TagSeeder, TechnologySeeder,
-- SiteSettingSeeder, SampleDataSeeder
--
-- IMPORTANT: Before running this seed, create an admin user via Supabase Auth:
--
--   1. Via Supabase Dashboard → Authentication → Users → Add User
--      Email: author@example.com
--      Password: password123
--      Name: Author
--
--   2. Then mark as admin:
--      UPDATE public.users SET is_admin = TRUE WHERE email = 'author@example.com';
--
--   3. Use the returned UUID in the sample data below (replace ADMIN_USER_ID).
-- ============================================================================

-- ============================================================================
-- CATEGORIES (CategorySeeder)
-- ============================================================================

INSERT INTO public.categories (name, slug, description, sort_order) VALUES
    ('技術', 'tech', '技術相關文章', 1),
    ('生活', 'life', '生活隨筆', 2),
    ('隨筆', 'essay', '雜文與隨筆', 3)
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- TAGS (TagSeeder)
-- ============================================================================

INSERT INTO public.tags (name, slug) VALUES
    ('Laravel', 'laravel'),
    ('PHP', 'php'),
    ('React', 'react'),
    ('Docker', 'docker'),
    ('AI', 'ai'),
    ('MySQL', 'mysql')
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- TECHNOLOGIES (TechnologySeeder)
-- ============================================================================

INSERT INTO public.technologies (name, slug, icon_class) VALUES
    ('Laravel', 'laravel', 'devicon-laravel-plain'),
    ('React', 'react', 'devicon-react-original'),
    ('Vue.js', 'vuejs', 'devicon-vuejs-plain'),
    ('Docker', 'docker', 'devicon-docker-plain'),
    ('MySQL', 'mysql', 'devicon-mysql-plain'),
    ('Redis', 'redis', 'devicon-redis-plain'),
    ('Tailwind CSS', 'tailwindcss', 'devicon-tailwindcss-plain'),
    ('TypeScript', 'typescript', 'devicon-typescript-plain')
ON CONFLICT (slug) DO NOTHING;

-- ============================================================================
-- SITE SETTINGS (SiteSettingSeeder)
-- ============================================================================

INSERT INTO public.site_settings (key, value, type) VALUES
    ('site_name', 'My Personal Blog', 'string'),
    ('site_description', '分享技術、生活與創作', 'string'),
    ('about_me', 'Hello! I am a developer passionate about web technologies.', 'text'),
    ('social_github', 'https://github.com/shulaplai', 'url'),
    ('social_linkedin', '', 'url'),
    ('home_seo_title', 'Personal Blog - Tech & Life', 'string'),
    ('home_seo_description', '分享技術文章、專案作品與小說創作', 'string')
ON CONFLICT (key) DO NOTHING;

-- ============================================================================
-- SAMPLE DATA (SampleDataSeeder)
-- NOTE: Replace ADMIN_USER_ID with the actual UUID of your admin user.
-- The admin user must exist in public.users (created via auth.users trigger).
-- ============================================================================

-- ============================================================================
-- SAMPLE DATA (posts, projects, novels, chapters)
-- Delegates to the seed_sample_data() RPC (migration 0007).
-- The RPC picks the first admin user automatically.
-- ============================================================================

SELECT seed_sample_data();
