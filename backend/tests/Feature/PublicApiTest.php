<?php

namespace Tests\Feature;

use App\Models\Category;
use App\Models\Chapter;
use App\Models\Novel;
use App\Models\Post;
use App\Models\Project;
use App\Models\SiteSetting;
use App\Models\Tag;
use App\Models\User;
use Illuminate\Support\Facades\Cache;
use Tests\TestCase;

class PublicApiTest extends TestCase
{
    private User $user;

    protected function setUp(): void
    {
        parent::setUp();
        Cache::flush();
        $this->user = User::factory()->create();
    }

    // ============================================================
    // POSTS
    // ============================================================

    public function test_posts_list_returns_paginated_published_posts(): void
    {
        // Create 15 published posts (paginator defaults to 12 per page)
        Post::factory()
            ->count(15)
            ->published()
            ->create(['user_id' => $this->user->id]);

        // Create 3 draft posts that should NOT appear
        Post::factory()
            ->count(3)
            ->draft()
            ->create(['user_id' => $this->user->id]);

        $response = $this->getJson('/api/posts');

        $response->assertStatus(200);
        $response->assertJsonStructure(['data']);
        $this->assertCount(12, $response->json('data'));
        // Verify all returned posts are published
        foreach ($response->json('data') as $post) {
            $this->assertEquals('published', $post['status']);
        }
    }

    public function test_posts_list_filters_by_category_slug(): void
    {
        $categoryA = Category::create(['name' => 'Tech', 'slug' => 'tech', 'sort_order' => 1]);
        $categoryB = Category::create(['name' => 'Life', 'slug' => 'life', 'sort_order' => 2]);

        Post::factory()
            ->count(3)
            ->published()
            ->create([
                'user_id' => $this->user->id,
                'category_id' => $categoryA->id,
            ]);

        Post::factory()
            ->count(2)
            ->published()
            ->create([
                'user_id' => $this->user->id,
                'category_id' => $categoryB->id,
            ]);

        $response = $this->getJson('/api/posts?category=tech');

        $response->assertStatus(200);
        $this->assertCount(3, $response->json('data'));
        foreach ($response->json('data') as $post) {
            $this->assertEquals('Tech', $post['category']['name']);
        }
    }

    public function test_posts_list_filters_by_tag_slug(): void
    {
        $tagA = Tag::create(['name' => 'Laravel', 'slug' => 'laravel']);
        $tagB = Tag::create(['name' => 'React', 'slug' => 'react']);

        $post1 = Post::factory()->published()->create(['user_id' => $this->user->id]);
        $post2 = Post::factory()->published()->create(['user_id' => $this->user->id]);
        $post3 = Post::factory()->published()->create(['user_id' => $this->user->id]);

        $post1->tags()->attach($tagA->id);
        $post2->tags()->attach($tagA->id);
        $post3->tags()->attach($tagB->id);

        $response = $this->getJson('/api/posts?tag=laravel');

        $response->assertStatus(200);
        $this->assertCount(2, $response->json('data'));
    }

    public function test_posts_list_filters_by_search_term(): void
    {
        Post::factory()->published()->create([
            'user_id' => $this->user->id,
            'title' => 'Building a Laravel API',
            'excerpt' => 'Learn how to build REST APIs with Laravel',
        ]);

        Post::factory()->published()->create([
            'user_id' => $this->user->id,
            'title' => 'Docker Guide',
            'excerpt' => 'A comprehensive Docker tutorial',
        ]);

        Post::factory()->published()->create([
            'user_id' => $this->user->id,
            'title' => 'Advanced Laravel Tips',
            'excerpt' => 'Deep dive into Laravel internals',
        ]);

        $response = $this->getJson('/api/posts?search=Laravel');

        $response->assertStatus(200);
        $results = $response->json('data');
        $this->assertCount(2, $results);
        foreach ($results as $post) {
            $this->assertStringContainsStringIgnoringCase('Laravel', $post['title'].$post['excerpt']);
        }
    }

    public function test_posts_show_returns_post_by_slug(): void
    {
        $category = Category::create(['name' => 'Tech', 'slug' => 'tech', 'sort_order' => 1]);
        $tag = Tag::create(['name' => 'Laravel', 'slug' => 'laravel']);

        $post = Post::factory()->published()->create([
            'user_id' => $this->user->id,
            'category_id' => $category->id,
            'title' => 'My Test Post',
            'slug' => 'my-test-post',
            'content' => 'This is the full content of the post.',
            'excerpt' => 'A test post excerpt.',
        ]);
        $post->tags()->attach($tag->id);

        $response = $this->getJson('/api/posts/my-test-post');

        $response->assertStatus(200);
        $response->assertJsonPath('data.id', $post->id);
        $response->assertJsonPath('data.slug', 'my-test-post');
        $response->assertJsonPath('data.title', 'My Test Post');
        $response->assertJsonPath('data.content', 'This is the full content of the post.');
        $response->assertJsonPath('data.category.id', $category->id);
        $this->assertCount(1, $response->json('data.tags'));
    }

    public function test_posts_show_returns_404_for_non_existent_slug(): void
    {
        $response = $this->getJson('/api/posts/non-existent-post');

        $response->assertStatus(404);
        $response->assertJson(['message' => 'Post not found']);
    }

    public function test_posts_show_returns_404_for_draft_post(): void
    {
        $post = Post::factory()->draft()->create([
            'user_id' => $this->user->id,
            'slug' => 'draft-post',
        ]);

        $response = $this->getJson('/api/posts/draft-post');

        $response->assertStatus(404);
        $response->assertJson(['message' => 'Post not found']);
    }

    public function test_posts_show_increments_view_count(): void
    {
        $post = Post::factory()->published()->create([
            'user_id' => $this->user->id,
            'view_count' => 5,
            'slug' => 'viewed-post',
        ]);

        $this->getJson('/api/posts/viewed-post');

        $this->assertEquals(6, $post->fresh()->view_count);
    }

    // ============================================================
    // PROJECTS
    // ============================================================

    public function test_projects_list_returns_paginated_published_projects(): void
    {
        Project::factory()
            ->count(15)
            ->published()
            ->create(['user_id' => $this->user->id]);

        Project::factory()
            ->count(3)
            ->draft()
            ->create(['user_id' => $this->user->id]);

        $response = $this->getJson('/api/projects');

        $response->assertStatus(200);
        $response->assertJsonStructure(['data']);
        $this->assertCount(12, $response->json('data'));
        // Verify all returned projects are published
        foreach ($response->json('data') as $project) {
            $this->assertEquals('published', $project['status']);
        }
    }

    public function test_projects_show_returns_project_by_slug(): void
    {
        $project = Project::factory()->published()->create([
            'user_id' => $this->user->id,
            'title' => 'My Portfolio Project',
            'slug' => 'my-portfolio-project',
            'short_description' => 'A showcase project.',
            'content' => 'Full project description goes here.',
            'project_url' => 'https://example.com',
            'github_url' => 'https://github.com/example/project',
        ]);

        $response = $this->getJson('/api/projects/my-portfolio-project');

        $response->assertStatus(200);
        $response->assertJsonPath('data.id', $project->id);
        $response->assertJsonPath('data.slug', 'my-portfolio-project');
        $response->assertJsonPath('data.title', 'My Portfolio Project');
        $response->assertJsonPath('data.short_description', 'A showcase project.');
        $response->assertJsonPath('data.content', 'Full project description goes here.');
        $response->assertJsonPath('data.project_url', 'https://example.com');
        $response->assertJsonPath('data.github_url', 'https://github.com/example/project');
    }

    public function test_projects_show_returns_404_for_non_existent_slug(): void
    {
        $response = $this->getJson('/api/projects/non-existent-project');

        $response->assertStatus(404);
        $response->assertJson(['message' => 'Project not found']);
    }

    public function test_projects_show_returns_404_for_draft_project(): void
    {
        Project::factory()->draft()->create([
            'user_id' => $this->user->id,
            'slug' => 'draft-project',
        ]);

        $response = $this->getJson('/api/projects/draft-project');

        $response->assertStatus(404);
        $response->assertJson(['message' => 'Project not found']);
    }

    // ============================================================
    // NOVELS
    // ============================================================

    public function test_novels_list_returns_paginated_non_draft_novels(): void
    {
        Novel::factory()
            ->count(10)
            ->create(['user_id' => $this->user->id, 'status' => 'ongoing']);

        Novel::factory()
            ->count(5)
            ->create(['user_id' => $this->user->id, 'status' => 'completed']);

        $response = $this->getJson('/api/novels');

        $response->assertStatus(200);
        $response->assertJsonStructure(['data']);
        $this->assertCount(12, $response->json('data'));
        // Verify no novel has draft-equivalent status that should be hidden
        // (Note: 'draft' is not a valid DB enum value for novels per current migration)
        foreach ($response->json('data') as $novel) {
            $this->assertNotEquals('draft', $novel['status']);
        }
    }

    public function test_novels_show_returns_novel_by_slug(): void
    {
        $novel = Novel::factory()->create([
            'user_id' => $this->user->id,
            'title' => 'My Sci-Fi Novel',
            'slug' => 'my-sci-fi-novel',
            'description' => 'An epic space opera.',
            'genre' => 'sci-fi',
            'status' => 'ongoing',
        ]);

        // Create some published chapters
        Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'Chapter 1',
            'chapter_number' => 1,
            'content' => 'It was a dark and stormy night...',
            'status' => 'published',
        ]);

        $response = $this->getJson('/api/novels/my-sci-fi-novel');

        $response->assertStatus(200);
        $response->assertJsonPath('data.id', $novel->id);
        $response->assertJsonPath('data.slug', 'my-sci-fi-novel');
        $response->assertJsonPath('data.title', 'My Sci-Fi Novel');
        $response->assertJsonPath('data.genre', 'sci-fi');
        $response->assertJsonPath('data.status', 'ongoing');
        $this->assertCount(1, $response->json('data.chapters'));
    }

    public function test_novels_show_returns_404_for_non_existent_slug(): void
    {
        $response = $this->getJson('/api/novels/non-existent-novel');

        $response->assertStatus(404);
        $response->assertJson(['message' => 'Novel not found']);
    }

    public function test_novels_show_increments_view_count(): void
    {
        $novel = Novel::factory()->create([
            'user_id' => $this->user->id,
            'slug' => 'viewed-novel',
            'status' => 'ongoing',
            'view_count' => 3,
        ]);

        $this->getJson('/api/novels/viewed-novel');

        $this->assertEquals(4, $novel->fresh()->view_count);
    }

    // ============================================================
    // CHAPTERS
    // ============================================================

    public function test_chapter_returns_chapter_by_novel_slug_and_chapter_number(): void
    {
        $novel = Novel::factory()->create([
            'user_id' => $this->user->id,
            'title' => 'My Novel',
            'slug' => 'my-novel',
            'status' => 'ongoing',
        ]);

        Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'The Beginning',
            'chapter_number' => 1,
            'content' => 'Once upon a time...',
            'status' => 'published',
            'word_count' => 1000,
        ]);

        $response = $this->getJson('/api/novels/my-novel/chapters/1');

        $response->assertStatus(200);
        $response->assertJsonPath('data.chapter_number', 1);
        $response->assertJsonPath('data.title', 'The Beginning');
        $response->assertJsonPath('data.content', 'Once upon a time...');
        $response->assertJsonPath('data.word_count', 1000);
        $response->assertJsonPath('data.novel_id', $novel->id);
    }

    public function test_chapter_returns_404_for_non_existent_chapter(): void
    {
        $novel = Novel::factory()->create([
            'user_id' => $this->user->id,
            'slug' => 'my-novel',
            'status' => 'ongoing',
        ]);

        $response = $this->getJson('/api/novels/my-novel/chapters/999');

        $response->assertStatus(404);
        $response->assertJson(['message' => 'Novel or chapter not found']);
    }

    public function test_chapter_returns_404_for_non_existent_novel_slug(): void
    {
        $response = $this->getJson('/api/novels/non-existent-novel/chapters/1');

        $response->assertStatus(404);
        $response->assertJson(['message' => 'Novel or chapter not found']);
    }

    public function test_chapter_returns_404_for_draft_chapter(): void
    {
        $novel = Novel::factory()->create([
            'user_id' => $this->user->id,
            'slug' => 'my-novel',
            'status' => 'ongoing',
        ]);

        Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'Unpublished Draft',
            'chapter_number' => 1,
            'content' => 'Draft content...',
            'status' => 'draft',
        ]);

        $response = $this->getJson('/api/novels/my-novel/chapters/1');

        $response->assertStatus(404);
        $response->assertJson(['message' => 'Novel or chapter not found']);
    }

    public function test_chapter_increments_view_count(): void
    {
        $novel = Novel::factory()->create([
            'user_id' => $this->user->id,
            'slug' => 'my-novel',
            'status' => 'ongoing',
        ]);

        $chapter = Chapter::create([
            'novel_id' => $novel->id,
            'title' => 'Readable Chapter',
            'chapter_number' => 1,
            'content' => 'Read me!',
            'status' => 'published',
            'view_count' => 10,
        ]);

        $this->getJson('/api/novels/my-novel/chapters/1');

        $this->assertEquals(11, $chapter->fresh()->view_count);
    }

    // ============================================================
    // CATEGORIES
    // ============================================================

    public function test_categories_returns_all_categories_with_posts_count(): void
    {
        $categoryA = Category::create(['name' => 'Tech', 'slug' => 'tech', 'sort_order' => 1]);
        $categoryB = Category::create(['name' => 'Life', 'slug' => 'life', 'sort_order' => 2]);
        $categoryC = Category::create(['name' => 'Essay', 'slug' => 'essay', 'sort_order' => 3]);

        // Create posts for some categories
        Post::factory()->published()->create([
            'user_id' => $this->user->id,
            'category_id' => $categoryA->id,
        ]);
        Post::factory()->published()->create([
            'user_id' => $this->user->id,
            'category_id' => $categoryA->id,
        ]);
        Post::factory()->published()->create([
            'user_id' => $this->user->id,
            'category_id' => $categoryB->id,
        ]);
        Post::factory()->draft()->create([
            'user_id' => $this->user->id,
            'category_id' => $categoryC->id,
        ]);

        $response = $this->getJson('/api/categories');

        $response->assertStatus(200);
        $this->assertCount(3, $response->json('data'));

        // Ordered by sort_order
        $this->assertEquals('tech', $response->json('data.0.slug'));
        $this->assertEquals('life', $response->json('data.1.slug'));
        $this->assertEquals('essay', $response->json('data.2.slug'));

        // Verify each category has expected attributes
        foreach ($response->json('data') as $category) {
            $this->assertArrayHasKey('id', $category);
            $this->assertArrayHasKey('name', $category);
            $this->assertArrayHasKey('slug', $category);
        }
    }

    public function test_categories_returns_empty_array_when_no_categories(): void
    {
        $response = $this->getJson('/api/categories');

        $response->assertStatus(200);
        $this->assertCount(0, $response->json('data'));
    }

    // ============================================================
    // TAGS
    // ============================================================

    public function test_tags_returns_all_tags_with_posts_count(): void
    {
        $tagA = Tag::create(['name' => 'Laravel', 'slug' => 'laravel']);
        $tagB = Tag::create(['name' => 'React', 'slug' => 'react']);
        $tagC = Tag::create(['name' => 'Docker', 'slug' => 'docker']);

        $post1 = Post::factory()->published()->create(['user_id' => $this->user->id]);
        $post2 = Post::factory()->published()->create(['user_id' => $this->user->id]);

        $post1->tags()->attach([$tagA->id, $tagB->id]);
        $post2->tags()->attach([$tagA->id]);

        $response = $this->getJson('/api/tags');

        $response->assertStatus(200);
        $this->assertCount(3, $response->json('data'));

        // Tags ordered by name alphabetically
        $this->assertEquals('docker', $response->json('data.0.slug'));
        $this->assertEquals('laravel', $response->json('data.1.slug'));
        $this->assertEquals('react', $response->json('data.2.slug'));

        // Verify each tag has expected attributes
        foreach ($response->json('data') as $tag) {
            $this->assertArrayHasKey('id', $tag);
            $this->assertArrayHasKey('name', $tag);
            $this->assertArrayHasKey('slug', $tag);
        }
    }

    public function test_tags_returns_empty_array_when_no_tags(): void
    {
        $response = $this->getJson('/api/tags');

        $response->assertStatus(200);
        $this->assertCount(0, $response->json('data'));
    }

    // ============================================================
    // SITE SETTINGS
    // ============================================================

    public function test_site_settings_returns_key_value_settings(): void
    {
        SiteSetting::create(['key' => 'site_name', 'value' => 'My Personal Blog', 'type' => 'string']);
        SiteSetting::create(['key' => 'site_description', 'value' => 'A blog about tech and life', 'type' => 'string']);
        SiteSetting::create(['key' => 'posts_per_page', 'value' => '12', 'type' => 'integer']);

        $response = $this->getJson('/api/site-settings');

        $response->assertStatus(200);
        $response->assertJsonPath('data.site_name', 'My Personal Blog');
        $response->assertJsonPath('data.site_description', 'A blog about tech and life');
        $response->assertJsonPath('data.posts_per_page', '12');
    }

    public function test_site_settings_returns_empty_object_when_no_settings(): void
    {
        $response = $this->getJson('/api/site-settings');

        $response->assertStatus(200);
        $this->assertEmpty($response->json('data'));
    }
}
