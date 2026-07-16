<?php

namespace App\Http\Resources;

use Illuminate\Http\Request;
use Illuminate\Http\Resources\Json\JsonResource;
use Illuminate\Support\Str;

class NovelListResource extends JsonResource
{
    public function toArray(Request $request): array
    {
        return [
            'id' => $this->id,
            'title' => $this->title,
            'slug' => $this->slug,
            'description' => $this->when($this->description, fn () => Str::limit($this->description, 200)),
            'cover_image' => $this->cover_image,
            'genre' => $this->genre,
            'status' => $this->status,
            'is_featured' => $this->is_featured,
            'view_count' => $this->view_count,
            'created_at' => $this->created_at,
            'author' => $this->whenLoaded('user', fn () => [
                'id' => $this->user->id,
                'name' => $this->user->name,
            ]),
            'chapters_count' => $this->whenLoaded('chapters_count'),
            'latest_chapter' => $this->whenLoaded('latestChapter', fn () => [
                'id' => $this->latestChapter->id,
                'title' => $this->latestChapter->title,
                'chapter_number' => $this->latestChapter->chapter_number,
                'published_at' => $this->latestChapter->published_at,
            ]),
        ];
    }
}
