<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\StorePostRequest;
use App\Http\Requests\UpdatePostRequest;
use App\Http\Resources\PostListResource;
use App\Http\Resources\PostResource;
use App\Models\Post;
use App\Traits\CacheVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Str;

class PostController extends Controller
{
    use CacheVersion;

    public function index(): JsonResponse
    {
        $posts = Post::with(['category', 'tags', 'user'])
            ->when(request('status'), fn ($q, $v) => $q->where('status', $v))
            ->when(request('search'), fn ($q, $v) => $q->where(function ($q) use ($v) {
                $q->where('title', 'like', "%{$v}%")
                    ->orWhere('excerpt', 'like', "%{$v}%");
            }))
            ->orderBy('created_at', 'desc')
            ->paginate(15);

        return response()->json(PostListResource::collection($posts)->response()->getData());
    }

    public function store(StorePostRequest $request): JsonResponse
    {
        $data = $request->validated();
        $data['slug'] = $data['slug'] ?? Str::slug($request->title);
        $data['user_id'] = auth()->id();

        $post = Post::create($data);

        if ($request->has('tags')) {
            $post->tags()->sync($request->tags);
        }

        $post->load(['category', 'tags', 'user']);

        $this->clearCache('posts');

        return response()->json([
            'message' => 'Post created successfully',
            'data' => new PostResource($post),
        ], 201);
    }

    public function show(Post $post): JsonResponse
    {
        $post->load(['category', 'tags', 'user']);

        return response()->json(['data' => new PostResource($post)]);
    }

    public function update(UpdatePostRequest $request, Post $post): JsonResponse
    {
        $data = $request->validated();
        if (empty($data['slug']) && $request->title) {
            $data['slug'] = Str::slug($request->title);
        }

        $post->update($data);

        if ($request->has('tags')) {
            $post->tags()->sync($request->tags);
        }

        $post->load(['category', 'tags', 'user']);

        $this->clearCache('posts');

        return response()->json([
            'message' => 'Post updated successfully',
            'data' => new PostResource($post),
        ]);
    }

    public function destroy(Post $post): JsonResponse
    {
        $post->delete();

        $this->clearCache('posts');

        return response()->json(null, 204);
    }
}
