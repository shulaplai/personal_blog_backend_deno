<?php

namespace App\Http\Controllers\Public;

use App\Http\Controllers\Controller;
use App\Http\Resources\CategoryResource;
use App\Models\Category;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;

class CategoryController extends Controller
{
    public function index(): JsonResponse
    {
        $json = Cache::remember('categories.list', now()->addHours(6), function () {
            $categories = Category::withCount('posts')
                ->orderBy('sort_order')
                ->get();

            return json_encode(['data' => CategoryResource::collection($categories)]);
        });

        return response()->json(json_decode($json, true));
    }
}
