<?php

namespace App\Http\Controllers\Admin;

use App\Enums\ChapterStatus;
use App\Enums\NovelStatus;
use App\Enums\PostStatus;
use App\Enums\ProjectStatus;
use App\Http\Controllers\Controller;
use App\Models\Chapter;
use App\Models\Media;
use App\Models\Novel;
use App\Models\Post;
use App\Models\Project;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\DB;

class DashboardController extends Controller
{
    public function index(): JsonResponse
    {
        [$postCounts, $projectCounts, $novelCounts, $chapterCounts, $mediaTotal] = DB::transaction(function () {
            return [
                // 1 query instead of 4
                Post::selectRaw('status, COUNT(*) as count')
                    ->groupBy('status')
                    ->pluck('count', 'status'),

                // 1 query instead of 3
                Project::selectRaw('status, COUNT(*) as count')
                    ->groupBy('status')
                    ->pluck('count', 'status'),

                // 1 query instead of 4
                Novel::selectRaw('status, COUNT(*) as count')
                    ->groupBy('status')
                    ->pluck('count', 'status'),

                // 1 query instead of 3
                Chapter::selectRaw('status, COUNT(*) as count')
                    ->groupBy('status')
                    ->pluck('count', 'status'),

                Media::count(),
            ];
        });

        return response()->json([
            'data' => [
                'posts' => [
                    'total' => $postCounts->sum(),
                    'published' => $postCounts[PostStatus::Published->value] ?? 0,
                    'draft' => $postCounts[PostStatus::Draft->value] ?? 0,
                    'archived' => $postCounts[PostStatus::Archived->value] ?? 0,
                ],
                'projects' => [
                    'total' => $projectCounts->sum(),
                    'published' => $projectCounts[ProjectStatus::Published->value] ?? 0,
                    'draft' => $projectCounts[ProjectStatus::Draft->value] ?? 0,
                ],
                'novels' => [
                    'total' => $novelCounts->sum(),
                    'ongoing' => $novelCounts[NovelStatus::Ongoing->value] ?? 0,
                    'completed' => $novelCounts[NovelStatus::Completed->value] ?? 0,
                    'hiatus' => $novelCounts[NovelStatus::Hiatus->value] ?? 0,
                ],
                'chapters' => [
                    'total' => $chapterCounts->sum(),
                    'published' => $chapterCounts[ChapterStatus::Published->value] ?? 0,
                    'draft' => $chapterCounts[ChapterStatus::Draft->value] ?? 0,
                ],
                'media' => [
                    'total' => $mediaTotal,
                ],
            ],
        ]);
    }
}
