<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class Series extends Model
{
    protected $fillable = [
        'user_id',
        'title',
        'description',
        'idea',
        'concept',
        'planned_episodes',
        'scenes_per_episode',
        'genre',
        'style',
        'aspect_ratio',
        'status',
        'settings',
        'default_music_style',
        'background_music_url',
    ];

    protected $casts = [
        'settings' => 'array',
        'planned_episodes' => 'integer',
    ];

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function characters(): HasMany
    {
        return $this->hasMany(SeriesCharacter::class)->orderBy('sort_order');
    }

    public function episodes(): HasMany
    {
        return $this->hasMany(SeriesEpisode::class)->orderBy('episode_number');
    }
}