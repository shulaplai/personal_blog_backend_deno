<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Http\Resources\TagResource;
use App\Models\Tag;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;

class TagController extends Controller
{
    public function index(): JsonResponse
    {
        $json = Cache::remember('tags.list', now()->addHours(6), function () {
            $tags = Tag::withCount('posts')
                ->orderBy('name')
                ->get();

            return json_encode(['data' => TagResource::collection($tags)]);
        });

        return response()->json(json_decode($json, true));
    }
}
