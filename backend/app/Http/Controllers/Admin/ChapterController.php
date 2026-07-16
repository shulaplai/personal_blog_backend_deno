<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreChapterRequest;
use App\Http\Requests\UpdateChapterRequest;
use App\Http\Resources\ChapterDetailResource;
use App\Http\Resources\ChapterResource;
use App\Models\Chapter;
use App\Models\Novel;
use App\Traits\CacheVersion;
use Illuminate\Http\JsonResponse;

class ChapterController extends Controller
{
    use CacheVersion;

    public function index(Novel $novel): JsonResponse
    {
        $chapters = $novel->chapters()->orderBy('chapter_number')->get();

        return response()->json(['data' => ChapterResource::collection($chapters)]);
    }

    public function store(StoreChapterRequest $request, Novel $novel): JsonResponse
    {
        $data = $request->validated();
        $data['novel_id'] = $novel->id;
        $data['word_count'] = str_word_count(strip_tags($data['content'] ?? ''));

        if (($data['status'] ?? 'draft') === 'published' && empty($data['published_at'])) {
            $data['published_at'] = now();
        }

        $chapter = $novel->chapters()->create($data);

        $this->clearCache('novels');

        return response()->json([
            'message' => 'Chapter created successfully',
            'data' => new ChapterDetailResource($chapter),
        ], 201);
    }

    public function show(Novel $novel, Chapter $chapter): JsonResponse
    {
        if ($chapter->novel_id !== $novel->id) {
            return response()->json(['message' => 'Not found'], 404);
        }

        return response()->json(['data' => new ChapterDetailResource($chapter)]);
    }

    public function update(UpdateChapterRequest $request, Novel $novel, Chapter $chapter): JsonResponse
    {
        if ($chapter->novel_id !== $novel->id) {
            return response()->json(['message' => 'Not found'], 404);
        }

        $data = $request->validated();

        if (isset($data['content'])) {
            $data['word_count'] = str_word_count(strip_tags($data['content']));
        }

        if (($data['status'] ?? $chapter->status) === 'published' && $chapter->status !== 'published') {
            $data['published_at'] = now();
        }

        $chapter->update($data);

        $this->clearCache('novels');

        return response()->json([
            'message' => 'Chapter updated successfully',
            'data' => new ChapterDetailResource($chapter),
        ]);
    }

    public function destroy(Novel $novel, Chapter $chapter): JsonResponse
    {
        if ($chapter->novel_id !== $novel->id) {
            return response()->json(['message' => 'Not found'], 404);
        }

        $chapter->delete();

        $this->clearCache('novels');

        return response()->json(null, 204);
    }
}
