<?php

namespace App\Http\Controllers\Public;

use App\Enums\PostStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\PostListResource;
use App\Http\Resources\PostResource;
use App\Models\Post;
use App\Traits\CacheVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;

class PostController extends Controller
{
    use CacheVersion;

    public function index(Request $request): JsonResponse
    {
        $suffix = md5(json_encode($request->only(['category', 'tag', 'search', 'page'])));
        $cacheKey = $this->versionedKey('posts', "list.{$suffix}");

        return response()->json(
            Cache::remember($cacheKey, now()->addHours(1), function () use ($request) {
                $query = Post::published()->with(['category', 'tags', 'user']);

                if ($request->has('category')) {
                    $query->whereHas('category', fn ($q) => $q->where('slug', $request->query('category')));
                }

                if ($request->has('tag')) {
                    $query->whereHas('tags', fn ($q) => $q->where('slug', $request->query('tag')));
                }

                if ($request->has('search')) {
                    $search = $request->query('search');
                    $query->where(function ($q) use ($search) {
                        $q->where('title', 'like', "%{$search}%")
                            ->orWhere('excerpt', 'like', "%{$search}%");
                    });
                }

                $posts = $query->orderBy('published_at', 'desc')->paginate(12);

                return PostListResource::collection($posts)->response()->getData(true);
            })
        );
    }

    public function show(string $slug): JsonResponse
    {
        $post = Post::where('slug', $slug)
            ->where('status', PostStatus::Published)
            ->first();

        if (! $post) {
            return response()->json(['message' => 'Post not found'], 404);
        }

        $post->increment('view_count');
        $post->load(['category', 'tags', 'user']);

        return response()->json([
            'data' => new PostResource($post),
        ], 200);
    }
}
