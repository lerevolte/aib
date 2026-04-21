<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class SeriesEpisode extends Model
{
    protected $fillable = [
        'series_id',
        'episode_number',
        'title',
        'synopsis',
        'script',
        'status',
        'final_video_url',
        'duration_seconds',
        'total_credits_used',
    ];

    protected $casts = [
        'total_credits_used' => 'decimal:4',
    ];

    public function series(): BelongsTo
    {
        return $this->belongsTo(Series::class);
    }

    public function scenes(): HasMany
    {
        return $this->hasMany(SeriesScene::class, 'episode_id')->orderBy('scene_number');
    }
}