<?php

namespace App\Http\Requests;

use App\Enums\ChapterStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class UpdateChapterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'title' => 'sometimes|required|string|max:255',
            'chapter_number' => 'sometimes|required|integer|min:1',
            'content' => 'sometimes|required|string',
            'status' => ['sometimes', 'required', Rule::enum(ChapterStatus::class)],
            'published_at' => 'nullable|date',
        ];
    }
}
