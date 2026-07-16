<?php

namespace App\Models;

use App\Enums\ChapterStatus;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\SoftDeletes;

#[Fillable([
    'novel_id',
    'title',
    'chapter_number',
    'content',
    'word_count',
    'status',
    'view_count',
    'published_at',
])]
class Chapter extends Model
{
    use SoftDeletes;

    protected $table = 'chapters';

    protected function casts(): array
    {
        return [
            'chapter_number' => 'integer',
            'word_count' => 'integer',
            'view_count' => 'integer',
            'status' => ChapterStatus::class,
            'published_at' => 'datetime',
        ];
    }

    public function novel(): BelongsTo
    {
        return $this->belongsTo(Novel::class);
    }

    public function scopePublished(Builder $query): void
    {
        $query->where('status', ChapterStatus::Published);
    }
}
