<?php

namespace App\Http\Controllers\Public;

use App\Enums\NovelStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\ChapterDetailResource;
use App\Http\Resources\NovelListResource;
use App\Http\Resources\NovelResource;
use App\Models\Novel;
use App\Traits\CacheVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class NovelController extends Controller
{
    use CacheVersion;

    public function index(Request $request): JsonResponse
    {
        $suffix = md5(json_encode($request->only(['genre', 'status', 'page'])));
        $cacheKey = $this->versionedKey('novels', "list.{$suffix}");

        return response()->json(
            Cache::remember($cacheKey, now()->addHours(1), function () use ($request) {
                $query = Novel::published()->with(['user'])->withCount('chapters');

                if ($request->has('genre')) {
                    $query->where('genre', $request->query('genre'));
                }

                if ($request->has('status')) {
                    $query->where('status', $request->query('status'));
                }

                $novels = $query->orderBy('updated_at', 'desc')->paginate(12);

                return NovelListResource::collection($novels)->response()->getData(true);
            })
        );
    }

    public function show(string $slug): JsonResponse
    {
        $novel = Novel::where('slug', $slug)
            ->where('status', '!=', NovelStatus::Draft)
            ->first();

        if (! $novel) {
            return response()->json(['message' => 'Novel not found'], 404);
        }

        $novel->increment('view_count');
        $novel->load([
            'user',
            'chapters' => fn ($q) => $q->published()->orderBy('chapter_number'),
        ]);

        return response()->json([
            'data' => new NovelResource($novel),
        ], 200);
    }

    public function chapter(string $novelSlug, int $chapterNumber): JsonResponse
    {
        $novel = Novel::where('slug', $novelSlug)
            ->where('status', '!=', NovelStatus::Draft)
            ->first();

        if (! $novel) {
            return response()->json(['message' => 'Novel or chapter not found'], 404);
        }

        $chapter = $novel->chapters()
            ->published()
            ->where('chapter_number', $chapterNumber)
            ->first();

        if (! $chapter) {
            return response()->json(['message' => 'Novel or chapter not found'], 404);
        }

        $chapter->increment('view_count');

        return response()->json([
            'data' => new ChapterDetailResource($chapter),
        ], 200);
    }
}
