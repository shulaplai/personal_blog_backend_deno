# Personal Blog Backend

Supabase-powered REST API for my personal blog, portfolio, and novels site.

## Tech Stack

- **Supabase** — PostgreSQL database, Auth, Storage, Edge Functions
- **Deno 2** — Edge Function runtime (TypeScript)
- **PostgREST** — Auto-generated REST API from database views

## Project Structure

```
supabase/
├── config.toml              # Supabase project config
├── migrations/              # PostgreSQL migrations (7 files)
├── seed.sql                 # Seed data
└── functions/               # Deno Edge Functions
    ├── _shared/             # Shared auth + CORS utilities
    ├── auth/                # Login, logout, me
    ├── admin-posts/         # Blog post CRUD
    ├── admin-projects/      # Project CRUD
    ├── admin-novels-chapters/ # Novel + chapter CRUD
    ├── admin-media/         # File upload/delete
    └── admin-settings/      # Site settings
```

## Getting Started

### Prerequisites

- [Supabase CLI](https://supabase.com/docs/guides/cli) 2.x+
- [Docker](https://docs.docker.com/get-docker/) (for local dev)

### Local Development

```bash
# Start local Supabase stack
supabase start

# Serve edge functions locally
supabase functions serve

# The API is available at:
# - PostgREST: http://127.0.0.1:54321/rest/v1/
# - Edge Functions: http://127.0.0.1:54321/functions/v1/
# - Studio: http://127.0.0.1:54323/
```

### Set Environment Variables

```bash
# For local function development, create supabase/functions/.env:
PROJECT_URL=http://127.0.0.1:54321
PROJECT_ANON_KEY=your-local-anon-key
PROJECT_SERVICE_ROLE_KEY=your-local-service-role-key
```

### Create Admin User

```bash
# 1. Create user via Supabase Auth (Dashboard or API)
# 2. Mark as admin:
supabase db push  # ensure migrations are applied
# Then in Supabase Studio SQL editor:
UPDATE public.users SET is_admin = TRUE WHERE email = 'your-email@example.com';

# 3. Seed sample data:
SELECT seed_sample_data();
```

### Deploy to Production

```bash
# Link to Supabase project (first time)
supabase link --project-ref eaqqcddvppuiahoeturs

# Push migrations
supabase db push

# Set production secrets
supabase secrets set --env-file .env

# Deploy all edge functions
supabase functions deploy
```

## API Endpoints

### Public (PostgREST)

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | `/rest/v1/post_list_view` | Published posts |
| GET | `/rest/v1/post_detail_view?slug=eq.{slug}` | Single post |
| GET | `/rest/v1/project_list_view` | Published projects |
| GET | `/rest/v1/project_detail_view?slug=eq.{slug}` | Single project |
| GET | `/rest/v1/novel_list_view` | Novels |
| GET | `/rest/v1/novel_detail_view?slug=eq.{slug}` | Single novel |
| GET | `/rest/v1/category_view` | Categories |
| GET | `/rest/v1/tag_view` | Tags |
| GET | `/rest/v1/site_settings` | Site settings |
| GET | `/rest/v1/rpc/health_check` | Health check |

### Auth (Edge Function)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/functions/v1/auth/login` | Login |
| POST | `/functions/v1/auth/logout` | Logout |
| GET | `/functions/v1/auth/me` | Current user |

### Admin (Edge Functions — Bearer token required)

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/functions/v1/admin-posts` | Create post |
| PUT | `/functions/v1/admin-posts/{id}` | Update post |
| DELETE | `/functions/v1/admin-posts/{id}` | Delete post |
| POST | `/functions/v1/admin-projects` | Create project |
| PUT | `/functions/v1/admin-projects/{id}` | Update project |
| DELETE | `/functions/v1/admin-projects/{id}` | Delete project |
| POST | `/functions/v1/admin-novels-chapters` | Create novel |
| PUT | `/functions/v1/admin-novels-chapters/{id}` | Update novel |
| DELETE | `/functions/v1/admin-novels-chapters/{id}` | Delete novel |
| POST | `/functions/v1/admin-novels-chapters/{id}/chapters` | Create chapter |
| PUT | `/functions/v1/admin-novels-chapters/{id}/chapters/{chId}` | Update chapter |
| DELETE | `/functions/v1/admin-novels-chapters/{id}/chapters/{chId}` | Delete chapter |
| POST | `/functions/v1/admin-media` | Upload media |
| DELETE | `/functions/v1/admin-media/{id}` | Delete media |
| PUT | `/functions/v1/admin-settings` | Update settings |
