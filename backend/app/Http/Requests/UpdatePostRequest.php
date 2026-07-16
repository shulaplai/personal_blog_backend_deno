<?php

namespace App\Http\Requests;

use App\Enums\PostStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdatePostRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'category_id' => 'nullable|exists:categories,id',
            'title' => 'sometimes|required|string|max:255',
            'slug' => 'nullable|string|max:300|unique:posts,slug,'.($this->route('post')->id ?? ''),
            'excerpt' => 'nullable|string|max:500',
            'content' => 'sometimes|required|string',
            'cover_image' => 'nullable|string|max:500',
            'status' => ['sometimes', 'required', Rule::enum(PostStatus::class)],
            'is_featured' => 'boolean',
            'tags' => 'nullable|array',
            'tags.*' => 'exists:tags,id',
            'published_at' => 'nullable|date',
        ];
    }
}
