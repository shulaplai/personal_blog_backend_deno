<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;

class ChapterDetailResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'novel_id' => $this->novel_id,
            'title' => $this->title,
            'chapter_number' => $this->chapter_number,
            'word_count' => $this->word_count,
            'status' => $this->status,
            'view_count' => $this->view_count,
            'published_at' => $this->published_at,
            'created_at' => $this->created_at,
            'content' => $this->content,
        ];
    }
}
