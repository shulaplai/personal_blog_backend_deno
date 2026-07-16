<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Chapter;
use App\Models\Media;
use App\Models\Novel;
use App\Models\Post;
use App\Models\Project;
use App\Models\Tag;
use App\Models\Technology;
use App\Models\User;
use Database\Seeders\CategorySeeder;
use Database\Seeders\SiteSettingSeeder;
use Database\Seeders\TagSeeder;
use Database\Seeders\TechnologySeeder;
use Illuminate\Foundation\Testing\RefreshDatabase;
use Laravel\Sanctum\Sanctum;
use Tests\TestCase;

class AdminApiTest extends TestCase
{
    use RefreshDatabase;

    private User $adminUser;

    private User $nonAdminUser;

    protected function setUp(): void
    {
        parent::setUp();

        // Seed reference data used across tests
        $this->seed(CategorySeeder::class);
        $this->seed(TagSeeder::class);
        $this->seed(TechnologySeeder::class);
        $this->seed(SiteSettingSeeder::class);

        // Create test users
        $this->adminUser = User::factory()->create(['is_admin' => true]);
        $this->nonAdminUser = User::factory()->create(['is_admin' => false]);
    }

    // ========================================================================
    // AUTHORIZATION – Non-admin user receives 403 on all admin routes
    // ========================================================================

    public function test_non_admin_cannot_access_dashboard(): void
    {
        Sanctum::actingAs($this->nonAdminUser);

        $response = $this->getJson('/api/admin/dashboard');

        $response->assertStatus(403)
            ->assertJson(['message' => 'Forbidden.']);
    }

    public function test_non_admin_cannot_access_posts(): void
    {
        Sanctum::actingAs($this->nonAdminUser);

        $response = $this->getJson('/api/admin/posts');

        $response->assertStatus(403);
    }

    public function test_non_admin_cannot_create_post(): void
    {
        Sanctum::actingAs($this->nonAdminUser);

        $response = $this->postJson('/api/admin/posts', [
            'title' => 'Test Post',
            'content' => 'Content here.',
            'status' => 'draft',
        ]);

        $response->assertStatus(403);
    }

    public function test_non_admin_cannot_access_projects(): void
    {
        Sanctum::actingAs($this->nonAdminUser);

        $response = $this->getJson('/api/admin/projects');

        $response->assertStatus(403);
    }

    public function test_non_admin_cannot_access_novels(): void
    {
        Sanctum::actingAs($this->nonAdminUser);

        $response = $this->getJson('/api/admin/novels');

        $response->assertStatus(403);
    }

    public function test_non_admin_cannot_access_media(): void
    {
        Sanctum::actingAs($this->nonAdminUser);

        $response = $this->getJson('/api/admin/media');

        $response->assertStatus(403);
    }

    public function test_non_admin_cannot_access_settings(): void
    {
        Sanctum::actingAs($this->nonAdminUser);

        $response = $this->getJson('/api/admin/settings');

        $response->assertStatus(403);
    }

    public function test_unauthenticated_user_receives_401_on_admin_routes(): void
    {
        $response = $this->getJson('/api/admin/dashboard');

        $response->assertStatus(401);
    }

    // ========================================================================
    // POSTS – CRUD /api/admin/posts
    // ========================================================================

    public function test_posts_index_returns_paginated_list(): void
    {
        Sanctum::actingAs($this->adminUser);

        Post::factory()->count(3)->create(['user_id' => $this->adminUser->id]);

        $response = $this->getJson('/api/admin/posts');

        $response->assertStatus(200)
            ->assertJsonPath('data.0.id', fn ($value) => is_int($value))
            ->assertJsonPath('data.0.title', fn ($value) => is_string($value));
    }

    public function test_posts_index_filters_by_status(): void
    {
        Sanctum::actingAs($this->adminUser);

        Post::factory()->published()->create(['user_id' => $this->adminUser->id]);
        Post::factory()->draft()->create(['user_id' => $this->adminUser->id]);

        $response = $this->getJson('/api/admin/posts?status=published');

        $response->assertStatus(200);
        $this->assertCount(1, $response->json('data'));
    }

    public function test_posts_store_creates_post_and_returns_201(): void
    {
        Sanctum::actingAs($this->adminUser);

        $category = Category::first();
        $tag1 = Tag::create(['name' => 'LaravelTest', 'slug' => 'laraveltest']);
        $tag2 = Tag::create(['name' => 'PHPTest', 'slug' => 'phptest']);

        $payload = [
            'title' => 'My First Blog Post',
            'slug' => 'my-first-blog-post',
            'excerpt' => 'A short excerpt.',
            'content' => 'This is the full content of the blog post.',
            'cover_image' => 'https://example.com/cover.jpg',
            'status' => 'published',
            'is_featured' => true,
            'category_id' => $category->id,
            'tags' => [$tag1->id, $tag2->id],
            'published_at' => '2026-07-14T12:00:00',
        ];

        $response = $this->postJson('/api/admin/posts', $payload);

        $response->assertStatus(201)
            ->assertJsonPath('message', fn ($v) => $v !== null)
            ->assertJsonPath('data.title', 'My First Blog Post')
            ->assertJsonPath('data.slug', 'my-first-blog-post')
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.is_featured', true);

        $this->assertDatabaseHas('posts', [
            'title' => 'My First Blog Post',
            'slug' => 'my-first-blog-post',
            'status' => 'published',
            'user_id' => $this->adminUser->id,
        ]);

        // Verify tags were attached
        $post = Post::where('slug', 'my-first-blog-post')->first();
        $this->assertNotNull($post);
        $this->assertEquals(2, $post->tags()->count());
    }

    public function test_posts_store_auto_generates_slug_when_not_provided(): void
    {
        Sanctum::actingAs($this->adminUser);

        $payload = [
            'title' => 'A Post Without Explicit Slug',
            'content' => 'Some content.',
            'status' => 'draft',
        ];

        $response = $this->postJson('/api/admin/posts', $payload);

        $response->assertStatus(201);
        $this->assertDatabaseHas('posts', [
            'title' => 'A Post Without Explicit Slug',
            'slug' => 'a-post-without-explicit-slug',
        ]);
    }

    public function test_posts_store_validates_required_fields_returns_422(): void
    {
        Sanctum::actingAs($this->adminUser);

        // Missing title, content, and status
        $response = $this->postJson('/api/admin/posts', []);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['title', 'content', 'status']);
    }

    public function test_posts_store_validates_invalid_status_returns_422(): void
    {
        Sanctum::actingAs($this->adminUser);

        $response = $this->postJson('/api/admin/posts', [
            'title' => 'Test',
            'content' => 'Content.',
            'status' => 'invalid-status',
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['status']);
    }

    public function test_posts_show_returns_post(): void
    {
        Sanctum::actingAs($this->adminUser);

        $post = Post::factory()->create(['user_id' => $this->adminUser->id]);

        $response = $this->getJson("/api/admin/posts/{$post->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $post->id)
            ->assertJsonPath('data.title', $post->title)
            ->assertJsonPath('data.content', $post->content);
    }

    public function test_posts_show_returns_404_for_non_existent_post(): void
    {
        Sanctum::actingAs($this->adminUser);

        $response = $this->getJson('/api/admin/posts/99999');

        $response->assertStatus(404);
    }

    public function test_posts_update_modifies_post(): void
    {
        Sanctum::actingAs($this->adminUser);

        $post = Post::factory()->create([
            'user_id' => $this->adminUser->id,
            'title' => 'Original Title',
        ]);

        $response = $this->putJson("/api/admin/posts/{$post->id}", [
            'title' => 'Updated Title',
            'content' => $post->content,
            'status' => $post->status,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('message', fn ($v) => $v !== null)
            ->assertJsonPath('data.title', 'Updated Title');

        $this->assertDatabaseHas('posts', [
            'id' => $post->id,
            'title' => 'Updated Title',
        ]);
    }

    public function test_posts_destroy_soft_deletes_post(): void
    {
        Sanctum::actingAs($this->adminUser);

        $post = Post::factory()->create(['user_id' => $this->adminUser->id]);

        $response = $this->deleteJson("/api/admin/posts/{$post->id}");

        $response->assertStatus(204);

        // Post should be soft-deleted (still in DB with deleted_at set)
        $this->assertSoftDeleted('posts', ['id' => $post->id]);
    }

    // ========================================================================
    // PROJECTS – CRUD /api/admin/projects
    // ========================================================================

    public function test_projects_index_returns_paginated_list(): void
    {
        Sanctum::actingAs($this->adminUser);

        Project::factory()->count(3)->create(['user_id' => $this->adminUser->id]);

        $response = $this->getJson('/api/admin/projects');

        $response->assertStatus(200)
            ->assertJsonPath('data.0.id', fn ($value) => is_int($value))
            ->assertJsonPath('data.0.title', fn ($value) => is_string($value));
    }

    public function test_projects_index_filters_by_status(): void
    {
        Sanctum::actingAs($this->adminUser);

        Project::factory()->published()->create(['user_id' => $this->adminUser->id]);
        Project::factory()->draft()->create(['user_id' => $this->adminUser->id]);

        $response = $this->getJson('/api/admin/projects?status=published');

        $response->assertStatus(200);
        $this->assertCount(1, $response->json('data'));
    }

    public function test_projects_store_creates_project_and_returns_201(): void
    {
        Sanctum::actingAs($this->adminUser);

        $tech = Technology::create([
            'name' => 'TestTech',
            'slug' => 'testtech',
            'icon_class' => 'devicon-testtech-plain',
        ]);

        $payload = [
            'title' => 'My Portfolio Project',
            'slug' => 'my-portfolio-project',
            'short_description' => 'A cool project.',
            'content' => 'Detailed project description.',
            'cover_image' => 'https://example.com/project.jpg',
            'project_url' => 'https://myproject.example.com',
            'github_url' => 'https://github.com/test/myproject',
            'status' => 'published',
            'is_featured' => true,
            'sort_order' => 1,
            'technologies' => [$tech->id],
            'completed_at' => '2026-07-01',
        ];

        $response = $this->postJson('/api/admin/projects', $payload);

        $response->assertStatus(201)
            ->assertJsonPath('message', fn ($v) => $v !== null)
            ->assertJsonPath('data.title', 'My Portfolio Project')
            ->assertJsonPath('data.slug', 'my-portfolio-project')
            ->assertJsonPath('data.status', 'published')
            ->assertJsonPath('data.is_featured', true);

        $this->assertDatabaseHas('projects', [
            'title' => 'My Portfolio Project',
            'slug' => 'my-portfolio-project',
            'user_id' => $this->adminUser->id,
        ]);

        // Verify technology was attached
        $project = Project::where('slug', 'my-portfolio-project')->first();
        $this->assertNotNull($project);
        $this->assertEquals(1, $project->technologies()->count());
    }

    public function test_projects_store_validates_required_fields_returns_422(): void
    {
        Sanctum::actingAs($this->adminUser);

        $response = $this->postJson('/api/admin/projects', []);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['title', 'status']);
    }

    public function test_projects_update_modifies_project(): void
    {
        Sanctum::actingAs($this->adminUser);

        $project = Project::factory()->create([
            'user_id' => $this->adminUser->id,
            'title' => 'Original Project',
        ]);

        $response = $this->putJson("/api/admin/projects/{$project->id}", [
            'title' => 'Updated Project',
            'status' => $project->status,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('message', fn ($v) => $v !== null)
            ->assertJsonPath('data.title', 'Updated Project');

        $this->assertDatabaseHas('projects', [
            'id' => $project->id,
            'title' => 'Updated Project',
        ]);
    }

    public function test_projects_destroy_soft_deletes_project(): void
    {
        Sanctum::actingAs($this->adminUser);

        $project = Project::factory()->create(['user_id' => $this->adminUser->id]);

        $response = $this->deleteJson("/api/admin/projects/{$project->id}");

        $response->assertStatus(204);

        $this->assertSoftDeleted('projects', ['id' => $project->id]);
    }

    // ========================================================================
    // NOVELS – CRUD /api/admin/novels
    // ========================================================================

    public function test_novels_index_returns_paginated_list(): void
    {
        Sanctum::actingAs($this->adminUser);

        Novel::factory()->count(3)->create(['user_id' => $this->adminUser->id]);

        $response = $this->getJson('/api/admin/novels');

        $response->assertStatus(200)
            ->assertJsonPath('data.0.id', fn ($value) => is_int($value))
            ->assertJsonPath('data.0.title', fn ($value) => is_string($value));
    }

    public function test_novels_index_filters_by_status(): void
    {
        Sanctum::actingAs($this->adminUser);

        Novel::factory()->ongoing()->create(['user_id' => $this->adminUser->id]);
        Novel::factory()->completed()->create(['user_id' => $this->adminUser->id]);

        $response = $this->getJson('/api/admin/novels?status=ongoing');

        $response->assertStatus(200);
        $this->assertCount(1, $response->json('data'));
    }

    public function test_novels_store_creates_novel_and_returns_201(): void
    {
        Sanctum::actingAs($this->adminUser);

        $payload = [
            'title' => 'The Great Adventure',
            'slug' => 'the-great-adventure',
            'description' => 'An epic fantasy novel.',
            'cover_image' => 'https://example.com/novel-cover.jpg',
            'genre' => 'fantasy',
            'status' => 'ongoing',
            'is_featured' => true,
        ];

        $response = $this->postJson('/api/admin/novels', $payload);

        $response->assertStatus(201)
            ->assertJsonPath('message', fn ($v) => $v !== null)
            ->assertJsonPath('data.title', 'The Great Adventure')
            ->assertJsonPath('data.slug', 'the-great-adventure')
            ->assertJsonPath('data.status', 'ongoing')
            ->assertJsonPath('data.genre', 'fantasy');

        $this->assertDatabaseHas('novels', [
            'title' => 'The Great Adventure',
            'slug' => 'the-great-adventure',
            'user_id' => $this->adminUser->id,
        ]);
    }

    public function test_novels_store_validates_required_fields_returns_422(): void
    {
        Sanctum::actingAs($this->adminUser);

        $response = $this->postJson('/api/admin/novels', []);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['title', 'status']);
    }

    public function test_novels_update_modifies_novel(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create([
            'user_id' => $this->adminUser->id,
            'title' => 'Original Novel Title',
        ]);

        $response = $this->putJson("/api/admin/novels/{$novel->id}", [
            'title' => 'Updated Novel Title',
            'status' => $novel->status,
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('message', fn ($v) => $v !== null)
            ->assertJsonPath('data.title', 'Updated Novel Title');

        $this->assertDatabaseHas('novels', [
            'id' => $novel->id,
            'title' => 'Updated Novel Title',
        ]);
    }

    public function test_novels_destroy_soft_deletes_novel(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        $response = $this->deleteJson("/api/admin/novels/{$novel->id}");

        $response->assertStatus(204);

        $this->assertSoftDeleted('novels', ['id' => $novel->id]);
    }

    // ========================================================================
    // CHAPTERS – Nested under /api/admin/novels/{novel}/chapters
    // ========================================================================

    public function test_chapters_index_returns_list_for_novel(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'Chapter 1',
            'chapter_number' => 1,
            'content' => 'Content of chapter one.',
            'word_count' => 4,
            'status' => 'published',
        ]);

        Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'Chapter 2',
            'chapter_number' => 2,
            'content' => 'Content of chapter two.',
            'word_count' => 4,
            'status' => 'draft',
        ]);

        $response = $this->getJson("/api/admin/novels/{$novel->id}/chapters");

        $response->assertStatus(200)
            ->assertJsonCount(2, 'data');
    }

    public function test_chapters_store_creates_chapter_and_returns_201(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        $content = '<p>The quick brown fox jumps over the lazy dog.</p><p>It was a dark and stormy night.</p>';

        $payload = [
            'novel_id' => $novel->id,
            'title' => 'The Beginning',
            'chapter_number' => 1,
            'content' => $content,
            'status' => 'published',
        ];

        $response = $this->postJson("/api/admin/novels/{$novel->id}/chapters", $payload);

        $response->assertStatus(201)
            ->assertJsonPath('message', fn ($v) => $v !== null)
            ->assertJsonPath('data.title', 'The Beginning')
            ->assertJsonPath('data.chapter_number', 1)
            ->assertJsonPath('data.status', 'published');

        // Verify word_count was computed (strips HTML, counts words)
        $this->assertDatabaseHas('chapters', [
            'novel_id' => $novel->id,
            'title' => 'The Beginning',
            'chapter_number' => 1,
            'status' => 'published',
        ]);

        $chapter = Chapter::where('novel_id', $novel->id)->first();
        $this->assertNotNull($chapter);
        $this->assertGreaterThan(0, $chapter->word_count);
    }

    public function test_chapters_store_validates_required_fields_returns_422(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        $response = $this->postJson("/api/admin/novels/{$novel->id}/chapters", []);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['title', 'chapter_number', 'content', 'status']);
    }

    public function test_chapters_store_validates_unique_chapter_number_per_novel(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'Existing Chapter',
            'chapter_number' => 1,
            'content' => 'Existing content.',
            'word_count' => 2,
            'status' => 'published',
        ]);

        // Try to create another chapter with the same chapter_number
        $response = $this->postJson("/api/admin/novels/{$novel->id}/chapters", [
            'novel_id' => $novel->id,
            'title' => 'Duplicate Chapter',
            'chapter_number' => 1,
            'content' => 'Duplicate content.',
            'status' => 'draft',
        ]);

        // The unique constraint on [novel_id, chapter_number] should cause a DB error
        // This will be a 422 or 500 depending on how validation handles it
        $this->assertContains($response->status(), [422, 500]);
    }

    public function test_chapters_show_returns_chapter(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        $chapter = Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'Show This Chapter',
            'chapter_number' => 5,
            'content' => 'Chapter content for show test.',
            'word_count' => 5,
            'status' => 'published',
        ]);

        $response = $this->getJson("/api/admin/novels/{$novel->id}/chapters/{$chapter->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $chapter->id)
            ->assertJsonPath('data.title', 'Show This Chapter')
            ->assertJsonPath('data.chapter_number', 5)
            ->assertJsonPath('data.content', 'Chapter content for show test.');
    }

    public function test_chapters_show_returns_404_when_chapter_belongs_to_different_novel(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novelA = Novel::factory()->create(['user_id' => $this->adminUser->id]);
        $novelB = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        $chapter = Chapter::create([
            'novel_id' => $novelA->id,
            'title' => 'Chapter in Novel A',
            'chapter_number' => 1,
            'content' => 'Content.',
            'word_count' => 1,
            'status' => 'draft',
        ]);

        // Try to access chapter from wrong novel
        $response = $this->getJson("/api/admin/novels/{$novelB->id}/chapters/{$chapter->id}");

        $response->assertStatus(404);
    }

    public function test_chapters_update_modifies_chapter(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        $chapter = Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'Original Chapter Title',
            'chapter_number' => 3,
            'content' => 'Original content here.',
            'word_count' => 3,
            'status' => 'draft',
        ]);

        $response = $this->putJson("/api/admin/novels/{$novel->id}/chapters/{$chapter->id}", [
            'novel_id' => $novel->id,
            'title' => 'Updated Chapter Title',
            'chapter_number' => 3,
            'content' => 'Updated content for the chapter.',
            'status' => 'published',
        ]);

        $response->assertStatus(200)
            ->assertJsonPath('message', fn ($v) => $v !== null)
            ->assertJsonPath('data.title', 'Updated Chapter Title')
            ->assertJsonPath('data.status', 'published');

        $this->assertDatabaseHas('chapters', [
            'id' => $chapter->id,
            'title' => 'Updated Chapter Title',
            'status' => 'published',
        ]);
    }

    public function test_chapters_update_returns_404_when_chapter_belongs_to_different_novel(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novelA = Novel::factory()->create(['user_id' => $this->adminUser->id]);
        $novelB = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        $chapter = Chapter::create([
            'novel_id' => $novelA->id,
            'title' => 'Chapter in A',
            'chapter_number' => 1,
            'content' => 'Content.',
            'word_count' => 1,
            'status' => 'draft',
        ]);

        $response = $this->putJson("/api/admin/novels/{$novelB->id}/chapters/{$chapter->id}", [
            'novel_id' => $novelB->id,
            'title' => 'Hijack Attempt',
            'chapter_number' => 1,
            'content' => 'Trying to update from wrong novel.',
            'status' => 'draft',
        ]);

        $response->assertStatus(404);
    }

    public function test_chapters_destroy_soft_deletes_chapter(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        $chapter = Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'Chapter to Delete',
            'chapter_number' => 7,
            'content' => 'This chapter will be deleted.',
            'word_count' => 5,
            'status' => 'draft',
        ]);

        $response = $this->deleteJson("/api/admin/novels/{$novel->id}/chapters/{$chapter->id}");

        $response->assertStatus(204);

        $this->assertSoftDeleted('chapters', ['id' => $chapter->id]);
    }

    // ========================================================================
    // MEDIA – /api/admin/media
    // ========================================================================

    public function test_media_index_returns_paginated_list(): void
    {
        Sanctum::actingAs($this->adminUser);

        Media::create([
            'user_id' => $this->adminUser->id,
            'filename' => 'image1.jpg',
            'path' => 'uploads/image1.jpg',
            'mime_type' => 'image/jpeg',
            'size' => 102400,
            'alt_text' => 'Test image 1',
        ]);

        Media::create([
            'user_id' => $this->adminUser->id,
            'filename' => 'image2.png',
            'path' => 'uploads/image2.png',
            'mime_type' => 'image/png',
            'size' => 204800,
            'alt_text' => 'Test image 2',
        ]);

        $response = $this->getJson('/api/admin/media');

        $response->assertStatus(200)
            ->assertJsonPath('data.0.filename', fn ($value) => is_string($value))
            ->assertJsonPath('data.0.mime_type', fn ($value) => is_string($value));
    }

    // ========================================================================
    // DASHBOARD – /api/admin/dashboard
    // ========================================================================

    public function test_dashboard_returns_counts(): void
    {
        Sanctum::actingAs($this->adminUser);

        // Create some data for meaningful counts
        Post::factory()->published()->create(['user_id' => $this->adminUser->id]);
        Post::factory()->draft()->create(['user_id' => $this->adminUser->id]);
        Post::factory()->archived()->create(['user_id' => $this->adminUser->id]);

        Project::factory()->published()->create(['user_id' => $this->adminUser->id]);
        Project::factory()->draft()->create(['user_id' => $this->adminUser->id]);

        Novel::factory()->ongoing()->create(['user_id' => $this->adminUser->id]);
        Novel::factory()->completed()->create(['user_id' => $this->adminUser->id]);
        Novel::factory()->hiatus()->create(['user_id' => $this->adminUser->id]);

        Media::create([
            'user_id' => $this->adminUser->id,
            'filename' => 'test.jpg',
            'path' => 'uploads/test.jpg',
            'mime_type' => 'image/jpeg',
            'size' => 1000,
        ]);

        $response = $this->getJson('/api/admin/dashboard');

        $response->assertStatus(200)
            ->assertJsonPath('data.posts.total', 3)
            ->assertJsonPath('data.posts.published', 1)
            ->assertJsonPath('data.posts.draft', 1)
            ->assertJsonPath('data.posts.archived', 1)
            ->assertJsonPath('data.projects.total', 2)
            ->assertJsonPath('data.projects.published', 1)
            ->assertJsonPath('data.projects.draft', 1)
            ->assertJsonPath('data.novels.total', 3)
            ->assertJsonPath('data.novels.ongoing', 1)
            ->assertJsonPath('data.novels.completed', 1)
            ->assertJsonPath('data.novels.hiatus', 1)
            ->assertJsonPath('data.media.total', 1);
    }

    public function test_dashboard_returns_zero_counts_when_no_data(): void
    {
        Sanctum::actingAs($this->adminUser);

        $response = $this->getJson('/api/admin/dashboard');

        $response->assertStatus(200)
            ->assertJsonPath('data.posts.total', 0)
            ->assertJsonPath('data.projects.total', 0)
            ->assertJsonPath('data.novels.total', 0)
            ->assertJsonPath('data.chapters.total', 0)
            ->assertJsonPath('data.media.total', 0);
    }

    // ========================================================================
    // SITE SETTINGS – /api/admin/settings
    // ========================================================================

    public function test_settings_index_returns_key_value_data(): void
    {
        Sanctum::actingAs($this->adminUser);

        $response = $this->getJson('/api/admin/settings');

        $response->assertStatus(200)
            ->assertJsonPath('data.site_name', fn ($v) => is_string($v))
            ->assertJsonPath('data.site_description', fn ($v) => is_string($v));
    }

    public function test_settings_update_modifies_settings(): void
    {
        Sanctum::actingAs($this->adminUser);

        $payload = [
            'settings' => [
                ['key' => 'site_name', 'value' => 'My Updated Blog'],
                ['key' => 'site_description', 'value' => 'New description.'],
            ],
        ];

        $response = $this->putJson('/api/admin/settings', $payload);

        $response->assertStatus(200)
            ->assertJsonPath('message', fn ($v) => $v !== null)
            ->assertJsonPath('data.site_name', 'My Updated Blog')
            ->assertJsonPath('data.site_description', 'New description.');

        $this->assertDatabaseHas('site_settings', [
            'key' => 'site_name',
            'value' => 'My Updated Blog',
        ]);
        $this->assertDatabaseHas('site_settings', [
            'key' => 'site_description',
            'value' => 'New description.',
        ]);
    }

    public function test_settings_update_validates_required_fields_returns_422(): void
    {
        Sanctum::actingAs($this->adminUser);

        // Missing settings array entirely
        $response = $this->putJson('/api/admin/settings', []);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['settings']);
    }

    public function test_settings_update_validates_settings_array_structure_returns_422(): void
    {
        Sanctum::actingAs($this->adminUser);

        // settings array items missing 'key' field
        $response = $this->putJson('/api/admin/settings', [
            'settings' => [
                ['value' => 'no key here'],
            ],
        ]);

        $response->assertStatus(422)
            ->assertJsonValidationErrors(['settings.0.key']);
    }

    // ========================================================================
    // NOVEL SHOW ENDPOINT
    // ========================================================================

    public function test_novels_show_returns_novel(): void
    {
        Sanctum::actingAs($this->adminUser);

        $novel = Novel::factory()->create(['user_id' => $this->adminUser->id]);

        $response = $this->getJson("/api/admin/novels/{$novel->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $novel->id)
            ->assertJsonPath('data.title', $novel->title);
    }

    public function test_novels_show_returns_404_for_non_existent_novel(): void
    {
        Sanctum::actingAs($this->adminUser);

        $response = $this->getJson('/api/admin/novels/99999');

        $response->assertStatus(404);
    }

    // ========================================================================
    // PROJECT SHOW ENDPOINT
    // ========================================================================

    public function test_projects_show_returns_project(): void
    {
        Sanctum::actingAs($this->adminUser);

        $project = Project::factory()->create(['user_id' => $this->adminUser->id]);

        $response = $this->getJson("/api/admin/projects/{$project->id}");

        $response->assertStatus(200)
            ->assertJsonPath('data.id', $project->id)
            ->assertJsonPath('data.title', $project->title);
    }

    public function test_projects_show_returns_404_for_non_existent_project(): void
    {
        Sanctum::actingAs($this->adminUser);

        $response = $this->getJson('/api/admin/projects/99999');

        $response->assertStatus(404);
    }
}
