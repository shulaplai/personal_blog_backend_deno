<?php

namespace App\Http\Requests;

use App\Enums\ChapterStatus;
use Illuminate\Foundation\Http\FormRequest;
use Illuminate\Validation\Rule;

class StoreChapterRequest extends FormRequest
{
    public function authorize(): bool
    {
        return true;
    }

    public function rules(): array
    {
        return [
            'title' => 'required|string|max:255',
            'chapter_number' => 'required|integer|min:1',
            'content' => 'required|string',
            'status' => ['required', Rule::enum(ChapterStatus::class)],
            'published_at' => 'nullable|date',
        ];
    }
}
