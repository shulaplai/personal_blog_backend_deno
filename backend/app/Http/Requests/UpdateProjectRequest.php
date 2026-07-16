<?php

namespace App\Http\Requests;

use App\Enums\ProjectStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateProjectRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'title' => 'sometimes|required|string|max:255',
            'slug' => 'nullable|string|max:300|unique:projects,slug,'.($this->route('project')->id ?? ''),
            'short_description' => 'nullable|string|max:500',
            'content' => 'nullable|string',
            'cover_image' => 'nullable|string|max:500',
            'project_url' => 'nullable|url|max:500',
            'github_url' => 'nullable|url|max:500',
            'status' => ['sometimes', 'required', Rule::enum(ProjectStatus::class)],
            'is_featured' => 'boolean',
            'sort_order' => 'integer',
            'technologies' => 'nullable|array',
            'technologies.*' => 'exists:technologies,id',
            'completed_at' => 'nullable|date',
        ];
    }
}
