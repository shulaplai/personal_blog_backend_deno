<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreNovelRequest;
use App\Http\Requests\UpdateNovelRequest;
use App\Http\Resources\NovelListResource;
use App\Http\Resources\NovelResource;
use App\Models\Novel;
use App\Traits\CacheVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Str;

class NovelController extends Controller
{
    use CacheVersion;

    public function index(): JsonResponse
    {
        $novels = Novel::with(['user'])
            ->withCount('chapters')
            ->when(request('status'), fn ($q, $v) => $q->where('status', $v))
            ->orderBy('updated_at', 'desc')
            ->paginate(15);

        return response()->json(NovelListResource::collection($novels)->response()->getData());
    }

    public function store(StoreNovelRequest $request): JsonResponse
    {
        $data = $request->validated();
        $data['slug'] = $data['slug'] ?? Str::slug($request->title);
        $data['user_id'] = auth()->id();

        $novel = Novel::create($data);
        $novel->load(['user', 'chapters']);

        $this->clearCache('novels');

        return response()->json([
            'message' => 'Novel created successfully',
            'data' => new NovelResource($novel),
        ], 201);
    }

    public function show(Novel $novel): JsonResponse
    {
        $novel->load(['user', 'chapters' => fn ($q) => $q->orderBy('chapter_number')]);

        return response()->json(['data' => new NovelResource($novel)]);
    }

    public function update(UpdateNovelRequest $request, Novel $novel): JsonResponse
    {
        $data = $request->validated();
        if (empty($data['slug']) && $request->title) {
            $data['slug'] = Str::slug($request->title);
        }

        $novel->update($data);
        $novel->load(['user', 'chapters' => fn ($q) => $q->orderBy('chapter_number')]);

        $this->clearCache('novels');

        return response()->json([
            'message' => 'Novel updated successfully',
            'data' => new NovelResource($novel),
        ]);
    }

    public function destroy(Novel $novel): JsonResponse
    {
        $novel->delete();

        $this->clearCache('novels');

        return response()->json(null, 204);
    }
}
