<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class SeriesCharacter extends Model
{
    protected $fillable = [
        'series_id',
        'name',
        'description',
        'appearance',
        'personality',
        'reference_images',
        'voice_settings',
        'elevenlabs_voice_id',
        'sort_order',
    ];

    protected $casts = [
        'reference_images' => 'array',
        'voice_settings' => 'array',
    ];

    public function series(): BelongsTo
    {
        return $this->belongsTo(Series::class);
    }

    public function scenes(): BelongsToMany
    {
        return $this->belongsToMany(SeriesScene::class, 'scene_character', 'character_id', 'scene_id')
            ->withPivot(['action', 'dialogue'])
            ->withTimestamps();
    }
}