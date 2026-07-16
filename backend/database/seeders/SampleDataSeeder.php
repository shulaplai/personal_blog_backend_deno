<?php

namespace Database\Seeders;

use App\Enums\ChapterStatus;
use App\Enums\NovelStatus;
use App\Enums\PostStatus;
use App\Enums\ProjectStatus;
use App\Models\Category;
use App\Models\Chapter;
use App\Models\Novel;
use App\Models\Post;
use App\Models\Project;
use App\Models\Tag;
use App\Models\Technology;
use App\Models\User;
use Illuminate\Database\Console\Seeds\WithoutModelEvents;
use Illuminate\Database\Seeder;

class SampleDataSeeder extends Seeder
{
    use WithoutModelEvents;

    /**
     * Run the database seeds.
     */
    public function run(): void
    {
        $user = User::first();

        if (! $user) {
            $user = User::factory()->create([
                'name' => 'Author',
                'email' => 'author@example.com',
                'password' => 'password123',
                'is_admin' => true,
            ]);
        }

        $this->seedPosts($user);
        $this->seedProjects($user);
        $this->seedNovels($user);
    }

    /**
     * Seed sample posts.
     */
    private function seedPosts(User $user): void
    {
        if (Post::query()->exists()) {
            return;
        }

        $techCategory = Category::where('slug', 'tech')->first();
        $laravelTag = Tag::where('slug', 'laravel')->first();
        $phpTag = Tag::where('slug', 'php')->first();
        $dockerTag = Tag::where('slug', 'docker')->first();

        $post1 = Post::firstOrCreate(
            ['slug' => 'building-restful-api-with-laravel'],
            [
                'user_id' => $user->id,
                'category_id' => $techCategory?->id,
                'title' => '使用 Laravel 建立 RESTful API',
                'slug' => 'building-restful-api-with-laravel',
                'excerpt' => '這篇文章介紹如何使用 Laravel 框架建立標準的 RESTful API。',
                'content' => "Laravel 是目前最受歡迎的 PHP 框架之一，它提供了許多強大的工具來建立 RESTful API。\n\n## 什麼是 RESTful API？\n\nREST（Representational State Transfer）是一種軟體架構風格，它定義了一組規則和約束，用於建立 Web 服務。\n\n## 使用 Laravel 建立 API\n\nLaravel 提供了 API 路由、資源控制器、Eloquent API 資源等功能，讓建立 API 變得非常簡單。\n\n## 總結\n\n使用 Laravel 建立 RESTful API 是一個高效且愉快的過程。",
                'status' => PostStatus::Published,
                'published_at' => now(),
            ]
        );

        if ($laravelTag) {
            $post1->tags()->syncWithoutDetaching([$laravelTag->id]);
        }
        if ($phpTag) {
            $post1->tags()->syncWithoutDetaching([$phpTag->id]);
        }

        $post2 = Post::firstOrCreate(
            ['slug' => 'docker-container-deployment'],
            [
                'user_id' => $user->id,
                'category_id' => $techCategory?->id,
                'title' => 'Docker 容器化部署實戰',
                'slug' => 'docker-container-deployment',
                'excerpt' => '深入了解 Docker 容器化技術，學習如何將應用程式打包並部署。',
                'content' => "Docker 是一個開源的容器化平台，它讓開發者可以將應用程式及其依賴打包到一個輕量級的容器中。\n\n## 為什麼使用 Docker？\n\nDocker 解決了「在我機器上可以運行」的問題，確保應用程式在任何環境中都能一致地運行。\n\n## Docker 基本概念\n\n- Image（映像檔）\n- Container（容器）\n- Dockerfile\n- Docker Compose\n\n## 實際部署流程\n\n從建立 Dockerfile 到使用 Docker Compose 管理多個服務，讓我們一步步來完成。",
                'status' => PostStatus::Published,
                'published_at' => now(),
            ]
        );

        if ($dockerTag) {
            $post2->tags()->syncWithoutDetaching([$dockerTag->id]);
        }

        $lifeCategory = Category::where('slug', 'life')->first();

        Post::firstOrCreate(
            ['slug' => 'my-2025-year-review'],
            [
                'user_id' => $user->id,
                'category_id' => $lifeCategory?->id,
                'title' => '我的 2025 年度回顧',
                'slug' => 'my-2025-year-review',
                'excerpt' => '回顧 2025 年，分享這一年的成長、收穫與反思。',
                'content' => "2025 年即將結束，這一年經歷了許多挑戰與成長。\n\n## 工作與技術\n\n今年學習了許多新技術，也在工作中應用了這些知識。\n\n## 生活與反思\n\n生活中也有一些重要的轉變，讓我重新思考了很多事情。\n\n## 展望 2026\n\n新的一年，我對自己有一些新的期許和目標。",
                'status' => PostStatus::Published,
                'published_at' => now(),
            ]
        );
    }

    /**
     * Seed sample projects.
     */
    private function seedProjects(User $user): void
    {
        if (Project::query()->exists()) {
            return;
        }

        $laravelTech = Technology::where('slug', 'laravel')->first();
        $reactTech = Technology::where('slug', 'react')->first();

        $project1 = Project::firstOrCreate(
            ['slug' => 'personal-blog-system'],
            [
                'user_id' => $user->id,
                'title' => '個人部落格系統',
                'slug' => 'personal-blog-system',
                'short_description' => '使用 Laravel + React 的全端部落格',
                'status' => ProjectStatus::Published,
            ]
        );

        if ($laravelTech) {
            $project1->technologies()->syncWithoutDetaching([$laravelTech->id]);
        }
        if ($reactTech) {
            $project1->technologies()->syncWithoutDetaching([$reactTech->id]);
        }

        Project::firstOrCreate(
            ['slug' => 'task-manager'],
            [
                'user_id' => $user->id,
                'title' => 'Task Manager',
                'slug' => 'task-manager',
                'short_description' => '任務管理應用',
                'status' => ProjectStatus::Draft,
            ]
        );
    }

    /**
     * Seed sample novels.
     */
    private function seedNovels(User $user): void
    {
        if (Novel::query()->exists()) {
            return;
        }

        $novel = Novel::firstOrCreate(
            ['slug' => 'interstellar-drift'],
            [
                'user_id' => $user->id,
                'title' => '星際漂流',
                'slug' => 'interstellar-drift',
                'description' => '在浩瀚的星際中，一個孤獨的漂流者尋找著回家的路。',
                'genre' => '科幻',
                'status' => NovelStatus::Ongoing,
            ]
        );

        $chapter1Content = "太空船的引擎發出低沉的轟鳴聲，震動傳遍了整個船艙。林曉站在觀景窗前，凝視著漸漸縮小的地球。\n\n「三十年的任務，」他輕聲自語，「回來的時候，一切都會不一樣了。」\n\n船長的聲音從廣播系統中傳來：「全體船員注意，我們將在十分鐘後進入超空間跳躍。請所有人在座位上繫好安全帶。」\n\n林曉最後看了一眼那顆藍色的星球，轉身走向自己的座位。他知道，這將是一段漫長的旅程。\n\n超空間跳躍的倒計時開始了。五、四、三、二、一——\n\n一道耀眼的白光閃過，太空船「遠征號」消失在星空中。";

        Chapter::firstOrCreate(
            ['novel_id' => $novel->id, 'chapter_number' => 1],
            [
                'novel_id' => $novel->id,
                'title' => '第一章：啟程',
                'chapter_number' => 1,
                'content' => $chapter1Content,
                'word_count' => mb_strlen($chapter1Content),
                'status' => ChapterStatus::Published,
                'published_at' => now(),
            ]
        );

        $chapter2Content = "超空間跳躍後的第三天，一切都很平靜。\n\n直到通訊官張敏在監控台上發現了一個異常的訊號。\n\n「船長，」她的聲音帶著一絲緊張，「我們收到了一個未知來源的訊號。」\n\n船長皺起眉頭：「能確認來源嗎？」\n\n「無法確認。訊號的頻率和編碼方式都不是我們已知的任何一種。」張敏的手指在控制台上快速操作著。「但有一點很奇怪——它似乎是在回應我們的導航信標。」\n\n林曉從座位上站起來，走到通訊台旁。「讓我看看。」\n\n他仔細分析著那些跳動的波形，突然，他的眼睛瞪大了。\n\n「這不是隨機訊號，」他低聲說，「這是一段有規律的訊息。有人在試圖和我們溝通。」\n\n船艙裡一片寂靜。\n\n在遠離地球數百光年的深空，他們並不孤單。";

        Chapter::firstOrCreate(
            ['novel_id' => $novel->id, 'chapter_number' => 2],
            [
                'novel_id' => $novel->id,
                'title' => '第二章：未知的訊號',
                'chapter_number' => 2,
                'content' => $chapter2Content,
                'word_count' => mb_strlen($chapter2Content),
                'status' => ChapterStatus::Draft,
                'published_at' => null,
            ]
        );
    }
}
