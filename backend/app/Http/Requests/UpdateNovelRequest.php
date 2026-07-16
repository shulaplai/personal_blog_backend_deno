<?php

namespace App\Http\Requests;

use App\Enums\NovelStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateNovelRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'title' => 'sometimes|required|string|max:255',
            'slug' => 'nullable|string|max:300|unique:novels,slug,'.($this->route('novel')->id ?? ''),
            'description' => 'nullable|string',
            'cover_image' => 'nullable|string|max:500',
            'genre' => 'nullable|string|max:100',
            'status' => ['sometimes', 'required', Rule::enum(NovelStatus::class)],
            'is_featured' => 'boolean',
        ];
    }
}
