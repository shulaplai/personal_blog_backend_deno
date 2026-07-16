<?php

namespace App\Http\Controllers\Admin;

use App\Http\Controllers\Controller;
use App\Http\Requests\StoreProjectRequest;
use App\Http\Requests\UpdateProjectRequest;
use App\Http\Resources\ProjectListResource;
use App\Http\Resources\ProjectResource;
use App\Models\Project;
use App\Traits\CacheVersion;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Str;

class ProjectController extends Controller
{
    use CacheVersion;

    public function index(): JsonResponse
    {
        $projects = Project::with(['technologies'])
            ->withCount('images')
            ->when(request('status'), fn ($q, $v) => $q->where('status', $v))
            ->orderBy('sort_order')
            ->orderBy('created_at', 'desc')
            ->paginate(15);

        return response()->json(ProjectListResource::collection($projects)->response()->getData());
    }

    public function store(StoreProjectRequest $request): JsonResponse
    {
        $data = $request->validated();
        $data['slug'] = $data['slug'] ?? Str::slug($request->title);
        $data['user_id'] = auth()->id();

        $project = Project::create($data);

        if ($request->has('technologies')) {
            $project->technologies()->sync($request->technologies);
        }

        $project->load(['technologies', 'images']);

        $this->clearCache('projects');

        return response()->json([
            'message' => 'Project created successfully',
            'data' => new ProjectResource($project),
        ], 201);
    }

    public function show(Project $project): JsonResponse
    {
        $project->load(['technologies', 'images']);

        return response()->json(['data' => new ProjectResource($project)]);
    }

    public function update(UpdateProjectRequest $request, Project $project): JsonResponse
    {
        $data = $request->validated();
        if (empty($data['slug']) && $request->title) {
            $data['slug'] = Str::slug($request->title);
        }

        $project->update($data);

        if ($request->has('technologies')) {
            $project->technologies()->sync($request->technologies);
        }

        $project->load(['technologies', 'images']);

        $this->clearCache('projects');

        return response()->json([
            'message' => 'Project updated successfully',
            'data' => new ProjectResource($project),
        ]);
    }

    public function destroy(Project $project): JsonResponse
    {
        $project->delete();

        $this->clearCache('projects');

        return response()->json(null, 204);
    }
}
