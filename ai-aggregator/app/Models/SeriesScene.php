<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\BelongsToMany;

class SeriesScene extends Model
{
    protected $fillable = [
        'episode_id',
        'scene_number',
        'title',
        'description',
        'dialogue',
        'action',
        'camera_direction',
        'location',
        'time_of_day',
        'mood',
        'duration_seconds',
        'image_prompt',
        'scene_image_url',
        'reference_image_url',
        'reference_scene_id',
        'video_prompt',
        'scene_video_url',
        'voice_audio_url',
        'music_audio_url',
        'lipsync_video_url',
        'final_scene_url',
        'voice_settings',
        'status',
        'credits_used',
    ];



    protected $casts = [
        'credits_used' => 'decimal:4',
        'voice_settings' => 'array',
    ];


    public function episode(): BelongsTo
    {
        return $this->belongsTo(SeriesEpisode::class, 'episode_id');
    }

    public function characters(): BelongsToMany
    {
        return $this->belongsToMany(SeriesCharacter::class, 'scene_character', 'scene_id', 'character_id')
            ->withPivot(['action', 'dialogue'])
            ->withTimestamps();
    }

    // Добавьте связь
    public function referenceScene(): BelongsTo
    {
        return $this->belongsTo(SeriesScene::class, 'reference_scene_id');
    }
}