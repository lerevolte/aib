<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class ElevenLabsService
{
    protected string $apiKey;
    protected string $baseUrl = 'https://api.elevenlabs.io/v1';

    public function __construct()
    {
        $this->apiKey = config('services.elevenlabs.api_key');
    }

    /**
     * Получить список доступных голосов
     */
    public function getVoices(): array
    {
        $response = Http::withHeaders($this->getHeaders())
            ->get("{$this->baseUrl}/voices");

        if (!$response->successful()) {
            throw new \RuntimeException('ElevenLabs API error: ' . $response->body());
        }

        return $response->json()['voices'] ?? [];
    }

    /**
     * Генерация речи из текста
     */
    public function textToSpeech(string $text, string $voiceId, array $settings = []): array
    {
        $payload = [
            'text' => $text,
            'model_id' => $settings['model_id'] ?? 'eleven_multilingual_v2',
            'voice_settings' => [
                'stability' => $settings['stability'] ?? 0.5,
                'similarity_boost' => $settings['similarity_boost'] ?? 0.75,
                'style' => $settings['style'] ?? 0.0,
                'use_speaker_boost' => $settings['use_speaker_boost'] ?? true,
            ],
        ];

        $response = Http::withHeaders($this->getHeaders())
            ->timeout(120)
            ->post("{$this->baseUrl}/text-to-speech/{$voiceId}", $payload);

        if (!$response->successful()) {
            throw new \RuntimeException('ElevenLabs TTS error: ' . $response->body());
        }

        // Сохраняем аудио
        $filename = 'audio/voice/' . Str::uuid() . '.mp3';
        Storage::disk('public')->put($filename, $response->body());

        return [
            'url' => Storage::disk('public')->url($filename),
            'path' => $filename,
        ];
    }

    /**
     * Генерация звуковых эффектов
     */
    public function generateSoundEffect(string $prompt, float $duration = 5.0): array
    {
        $payload = [
            'text' => $prompt,
            'duration_seconds' => $duration,
        ];

        $response = Http::withHeaders($this->getHeaders())
            ->timeout(120)
            ->post("{$this->baseUrl}/sound-generation", $payload);

        if (!$response->successful()) {
            throw new \RuntimeException('ElevenLabs Sound error: ' . $response->body());
        }

        $filename = 'audio/sfx/' . Str::uuid() . '.mp3';
        Storage::disk('public')->put($filename, $response->body());

        return [
            'url' => Storage::disk('public')->url($filename),
            'path' => $filename,
        ];
    }

    protected function getHeaders(): array
    {
        return [
            'xi-api-key' => $this->apiKey,
            'Content-Type' => 'application/json',
            'Accept' => 'audio/mpeg',
        ];
    }
}