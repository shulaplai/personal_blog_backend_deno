# CLAUDE.md

Personal blog backend — Supabase-powered REST API with PostgreSQL, Auth, Storage, and Deno Edge Functions.

## Project Overview

Three-layer personal website system:
1. **Website** — public-facing display of portfolio, blog, novels
2. **CMS** — admin panel to manage all content (CRUD)
3. **Backend (this repo)** — Supabase database + Deno Edge Functions API

## Project Structure

```
personal_blog_backend_deno/
├── supabase/
│   ├── config.toml              # Supabase project configuration
│   ├── migrations/              # 7 PostgreSQL migration files
│   ├── seed.sql                 # Seed data (categories, tags, sample content)
│   └── functions/               # Deno Edge Functions
│       ├── deno.json            # Import map (npm specifiers)
│       ├── _shared/             # Shared utilities (auth, cors)
│       │   ├── auth.ts          # requireAdmin(), getSupabaseAdmin()
│       │   └── cors.ts          # CORS_HEADERS, corsResponse()
│       ├── auth/                # GET /auth/me, POST /auth/login, POST /auth/logout
│       ├── admin-posts/         # POST/PUT/DELETE /admin/posts
│       ├── admin-projects/      # POST/PUT/DELETE /admin/projects
│       ├── admin-novels-chapters/ # POST/PUT/DELETE /admin/novels[/{id}/chapters[/{id}]]
│       ├── admin-media/         # POST/DELETE /admin/media
│       └── admin-settings/      # PUT /admin/settings
└── CLAUDE.md
```

## Commands

```bash
# Local development (requires Supabase CLI + Docker)
supabase start                     # Start local Supabase stack
supabase functions serve           # Start local edge function server

# Database
supabase db push                   # Push migrations to remote
supabase db reset                  # Reset local DB and re-run migrations + seed

# Deployment
supabase functions deploy          # Deploy all edge functions
supabase functions deploy <name>   # Deploy a single function
supabase secrets set --env-file .env  # Set environment variables

# After first deploy, create an admin user:
#   1. Go to Supabase Dashboard → Authentication → Users → Add User
#   2. UPDATE public.users SET is_admin = TRUE WHERE email = '<email>';
#   3. Call SELECT seed_sample_data(); to populate sample content
```

## Architecture

**Pattern: Edge Functions for writes, PostgREST views for reads.**

- **Public GET endpoints** — served directly by PostgREST via database views (no edge functions needed)
- **Auth endpoints** — thin wrapper around Supabase Auth that enriches with `is_admin` from `public.users`
- **Admin write endpoints** — Deno edge functions that authenticate via JWT, verify `is_admin`, then perform CRUD

### Edge Functions (6)

| Function | Routes |
|---|---|
| `auth` | GET /auth/me, POST /auth/login, POST /auth/logout |
| `admin-posts` | POST/PUT/DELETE /admin/posts |
| `admin-projects` | POST/PUT/DELETE /admin/projects |
| `admin-novels-chapters` | POST/PUT/DELETE /admin/novels, /admin/novels/{id}/chapters |
| `admin-media` | POST/DELETE /admin/media |
| `admin-settings` | PUT /admin/settings |

### Database (PostgreSQL via PostgREST)

| View | Purpose |
|---|---|
| `post_list_view` | Blog post list (no content field) |
| `post_detail_view` | Single blog post (with content) |
| `project_list_view` | Project list (no content/images) |
| `project_detail_view` | Single project (with content + images) |
| `novel_list_view` | Novel list (truncated description) |
| `novel_detail_view` | Single novel (with all chapters) |
| `chapter_list_view` | Chapter list (no content) |
| `chapter_detail_view` | Single chapter (with content) |
| `category_view` | Categories with post counts |
| `tag_view` | Tags with post counts |
| `technology_view` | Technologies |
| `media_view` | Media with uploader info |
| `dashboard_stats_view` | Aggregate counts for admin dashboard |

### RPC Functions

| Function | Purpose |
|---|---|
| `health_check()` | Health check endpoint |
| `increment_post_view(slug)` | Increment post view count |
| `increment_novel_view(slug)` | Increment novel view count |
| `increment_chapter_view(slug, num)` | Increment chapter view count |
| `filter_posts_by_category(slug)` | Filter posts by category |
| `filter_posts_by_tag(slug)` | Filter posts by tag |
| `filter_novels_by_genre(genre)` | Filter novels by genre |
| `seed_sample_data()` | Seed sample posts, projects, novels |

## API Routes

```
# Public (PostgREST — no edge functions needed)
GET    /rest/v1/post_list_view?status=eq.published&order=published_at.desc
GET    /rest/v1/post_detail_view?slug=eq.{slug}
GET    /rest/v1/project_list_view?status=eq.published
GET    /rest/v1/project_detail_view?slug=eq.{slug}
GET    /rest/v1/novel_list_view?status=neq.draft
GET    /rest/v1/novel_detail_view?slug=eq.{slug}
GET    /rest/v1/chapter_list_view?novel_id=eq.{id}
GET    /rest/v1/chapter_detail_view?id=eq.{id}
GET    /rest/v1/category_view
GET    /rest/v1/tag_view
GET    /rest/v1/technology_view
GET    /rest/v1/site_settings
GET    /rest/v1/rpc/health_check

# Auth (Edge Function)
POST   /functions/v1/auth/login
POST   /functions/v1/auth/logout
GET    /functions/v1/auth/me

# Admin (Edge Functions — require Bearer token + is_admin)
GET    /rest/v1/dashboard_stats_view           (PostgREST)
POST   /functions/v1/admin-posts
PUT    /functions/v1/admin-posts/{id}
DELETE /functions/v1/admin-posts/{id}
POST   /functions/v1/admin-projects
PUT    /functions/v1/admin-projects/{id}
DELETE /functions/v1/admin-projects/{id}
POST   /functions/v1/admin-novels-chapters
PUT    /functions/v1/admin-novels-chapters/{id}
DELETE /functions/v1/admin-novels-chapters/{id}
POST   /functions/v1/admin-novels-chapters/{id}/chapters
PUT    /functions/v1/admin-novels-chapters/{id}/chapters/{chId}
DELETE /functions/v1/admin-novels-chapters/{id}/chapters/{chId}
POST   /functions/v1/admin-media
DELETE /functions/v1/admin-media/{id}
PUT    /functions/v1/admin-settings
```

## Auth & Security

- **Auth:** Supabase Auth (JWT-based, replaces Laravel Sanctum)
- **RLS:** Row Level Security on all tables — public can read published content, admin can write
- **Edge functions:** Use `requireAdmin()` guard that validates JWT and checks `is_admin`
- **Storage:** Media bucket — public read, admin-only upload/delete

## Tech Stack

- **Supabase** — PostgreSQL, Auth, Storage, Edge Functions
- **Deno 2** — Edge Function runtime
- **PostgREST** — Auto-generated REST API from database views
- **Supabase JS SDK v2** — Database and Auth client
