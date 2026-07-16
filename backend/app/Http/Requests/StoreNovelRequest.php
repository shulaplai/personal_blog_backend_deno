<?php

namespace App\Http\Requests;

use App\Enums\NovelStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreNovelRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'title' => 'required|string|max:255',
            'slug' => 'nullable|string|max:300|unique:novels,slug',
            'description' => 'nullable|string',
            'cover_image' => 'nullable|string|max:500',
            'genre' => 'nullable|string|max:100',
            'status' => ['required', Rule::enum(NovelStatus::class)],
            'is_featured' => 'boolean',
        ];
    }
}
