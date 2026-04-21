<?php

namespace App\Services;

use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class MusicService
{
    /**
     * Предустановленные стили музыки (можно загрузить свои треки)
     */
    protected array $musicLibrary = [
        'dramatic' => 'music/presets/dramatic.mp3',
        'romantic' => 'music/presets/romantic.mp3',
        'action' => 'music/presets/action.mp3',
        'comedy' => 'music/presets/comedy.mp3',
        'horror' => 'music/presets/horror.mp3',
        'peaceful' => 'music/presets/peaceful.mp3',
        'sad' => 'music/presets/sad.mp3',
        'epic' => 'music/presets/epic.mp3',
    ];

    /**
     * Получить список доступных стилей музыки
     */
    public function getStyles(): array
    {
        return array_keys($this->musicLibrary);
    }

    /**
     * Получить URL музыки по стилю
     */
    public function getMusicByStyle(string $style): ?string
    {
        $path = $this->musicLibrary[$style] ?? null;
        
        if ($path && Storage::disk('public')->exists($path)) {
            return Storage::disk('public')->url($path);
        }

        return null;
    }

    /**
     * Загрузить пользовательскую музыку
     */
    public function uploadMusic(string $base64Audio, string $name): string
    {
        $filename = 'music/custom/' . Str::slug($name) . '_' . Str::random(8) . '.mp3';
        Storage::disk('public')->put($filename, base64_decode($base64Audio));

        return Storage::disk('public')->url($filename);
    }
}