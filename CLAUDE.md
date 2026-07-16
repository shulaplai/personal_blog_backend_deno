# CLAUDE.md

Personal blog backend — Laravel 13 REST API with Sanctum auth, MySQL, Redis, and MinIO.

## Project Overview

Three-layer personal website system:
1. **Website** — public-facing display of portfolio, blog, novels
2. **CMS** — admin panel to manage all content (CRUD)
3. **Backend (this repo)** — REST API + database

## Project Structure

```
personal_blog_backend/
├── backend/                  # Laravel 13 application
│   ├── app/
│   │   ├── Console/Commands/     — AdminCreateCommand
│   │   ├── Http/Controllers/    — Auth + Public + Admin controllers
│   │   ├── Http/Requests/       — 9 FormRequest validation classes
│   │   ├── Http/Resources/      — 15 API Resource classes
│   │   └── Models/              — 11 Eloquent models
│   ├── database/migrations/     — 14 migration files
│   ├── database/seeders/        — 5 seeders
│   ├── routes/api.php           — All API routes
│   └── .env / .env.example
├── deployment/
│   └── prod/
│       ├── Dockerfile            # Production Docker image
│       ├── docker-compose.yaml   # Production orchestration
│       ├── nginx.conf            # Nginx server config
│       ├── opcache.ini           # PHP OPcache settings
│       └── supervisor.conf       # Supervisor process manager
├── docker-compose.yml            # Local dev infrastructure (MySQL, Redis, MinIO)
└── CLAUDE.md
```

## Commands

```bash
# Local development
cd backend
cp .env.example .env
php artisan migrate
php artisan db:seed
php artisan admin:create          # Creates CMS admin user
php artisan serve                 # Start dev server

# Local dev infrastructure (Docker - MySQL, Redis, MinIO)
docker compose up -d              # From project root

# Code quality
cd backend && ./vendor/bin/pint   # Laravel Pint (PHP CS Fixer)

# Testing
cd backend && ./vendor/bin/phpunit

# Production deployment
cd deployment/prod
docker compose up -d              # Full stack: app + nginx + mysql + redis + minio
docker compose exec app php artisan migrate
docker compose exec app php artisan admin:create
```

## Architecture

**Pattern: Controller → Service → Model.** Controllers handle request/response. Service layer can be added if business logic grows complex.

### Controllers (16)
| Layer | Controllers |
|---|---|
| Auth | `AuthController` (login/logout/me) |
| Public | `PostController`, `ProjectController`, `NovelController`, `SiteSettingController`, `CategoryController`, `TagController` |
| Admin | `Admin/PostController`, `Admin/ProjectController`, `Admin/NovelController`, `Admin/ChapterController`, `Admin/MediaController`, `Admin/SiteSettingController`, `Admin/DashboardController` |

## Database Schema (13 tables)

| Table | Purpose |
|---|---|
| users | CMS admin accounts |
| categories | Blog categories (tech, life, essay) |
| tags | Blog tags (Laravel, React, Docker...) |
| posts | Blog articles (soft deletes, status: draft/published/archived) |
| post_tag | Post ↔ Tag pivot |
| projects | Portfolio showcase (soft deletes) |
| project_images | Gallery images per project |
| technologies | Tech stack tags for projects |
| project_technology | Project ↔ Technology pivot |
| novels | Long-form fiction (soft deletes, status: ongoing/completed/hiatus) |
| chapters | Novel chapters (soft deletes, unique novel_id + chapter_number) |
| media | File uploads |
| site_settings | Key-value site configuration |

## Auth & Middleware

- **Auth:** Laravel Sanctum (token-based)
- CMS admin routes under `/api/admin/*` require `auth:sanctum` middleware
- Public routes (`/api/posts`, `/api/projects`, etc.) are unauthenticated

## API Routes

```
# Public
GET    /api/posts
GET    /api/posts/{slug}
GET    /api/projects
GET    /api/projects/{slug}
GET    /api/novels
GET    /api/novels/{slug}
GET    /api/novels/{slug}/chapters/{chapterNumber}
GET    /api/categories
GET    /api/tags
GET    /api/site-settings

# Auth
POST   /api/auth/login
POST   /api/auth/logout  (auth)
GET    /api/auth/me       (auth)

# Admin (auth:sanctum)
GET    /api/admin/dashboard
GET|POST|PUT|DELETE /api/admin/posts
GET|POST|PUT|DELETE /api/admin/projects
GET|POST|PUT|DELETE /api/admin/novels
GET|POST /api/admin/novels/{novel}/chapters
GET|PUT|DELETE /api/admin/novels/{novel}/chapters/{chapter}
GET|POST /api/admin/media
DELETE /api/admin/media/{media}
GET|PUT /api/admin/settings
```

## Tech Stack

- **PHP 8.3 / Laravel 13** with Sanctum API auth
- **MySQL 8.0** (primary DB)
- **Redis 7** (cache/queue/session)
- **MinIO** (S3-compatible file storage)
- **Docker + Docker Compose** (production: app + nginx + MySQL + Redis + MinIO)
- **Laravel Pint** (code style)
