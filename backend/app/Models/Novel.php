<?php

namespace App\Models;

use App\Enums\NovelStatus;
use Database\Factories\NovelFactory;
use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Builder;
use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;
use Illuminate\Database\Eloquent\SoftDeletes;

#[Fillable([
    'user_id',
    'title',
    'slug',
    'description',
    'cover_image',
    'genre',
    'status',
    'is_featured',
    'view_count',
])]
class Novel extends Model
{
    /** @use HasFactory<NovelFactory> */
    use HasFactory, SoftDeletes;

    protected $table = 'novels';

    protected function casts(): array
    {
        return [
            'status' => NovelStatus::class,
            'is_featured' => 'boolean',
            'view_count' => 'integer',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function chapters(): HasMany
    {
        return $this->hasMany(Chapter::class)->orderBy('chapter_number');
    }

    public function latestChapter(): HasMany
    {
        return $this->hasOne(Chapter::class)
            ->published()
            ->orderBy('chapter_number', 'desc');
    }

    public function scopePublished(Builder $query): void
    {
        $query->where('status', '!=', NovelStatus::Draft);
    }
}
