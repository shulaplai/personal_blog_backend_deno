<?php

namespace App\Http\Controllers\Public;

use App\Enums\ProjectStatus;
use App\Http\Controllers\Controller;
use App\Http\Resources\ProjectListResource;
use App\Http\Resources\ProjectResource;
use App\Models\Project;
use App\Traits\CacheVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Cache;

class ProjectController extends Controller
{
    use CacheVersion;

    public function index(): JsonResponse
    {
        $suffix = md5(json_encode(request()->only(['page'])));
        $cacheKey = $this->versionedKey('projects', "list.{$suffix}");

        return response()->json(
            Cache::remember($cacheKey, now()->addHours(1), function () {
                $projects = Project::published()
                    ->with(['technologies'])
                    ->withCount('images')
                    ->orderBy('sort_order', 'asc')
                    ->orderBy('created_at', 'desc')
                    ->paginate(12);

                return ProjectListResource::collection($projects)->response()->getData(true);
            })
        );
    }

    public function show(string $slug): JsonResponse
    {
        $project = Project::where('slug', $slug)
            ->where('status', ProjectStatus::Published)
            ->first();

        if (! $project) {
            return response()->json(['message' => 'Project not found'], 404);
        }

        $project->load(['technologies', 'images' => fn ($q) => $q->orderBy('sort_order')]);

        return response()->json([
            'data' => new ProjectResource($project),
        ], 200);
    }
}
