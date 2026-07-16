<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Attributes\Fillable;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

#[Fillable([
    'project_id',
    'image_path',
    'caption',
    'sort_order',
])]
class ProjectImage extends Model
{
    protected $table = 'project_images';

    public function project(): BelongsTo
    {
        return $this->belongsTo(Project::class);
    }
}
