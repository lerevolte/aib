<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class SyncLabsService
{
    protected string $apiKey;
    protected string $baseUrl = 'https://api.synclabs.so';

    public function __construct()
    {
        $this->apiKey = config('services.synclabs.api_key');
    }

    /**
     * Создать видео с синхронизацией губ
     */
    public function createLipSync(string $videoUrl, string $audioUrl): array
    {
        // Шаг 1: Создаём задачу
        $response = Http::withHeaders($this->getHeaders())
            ->timeout(60)
            ->post("{$this->baseUrl}/video", [
                'videoUrl' => $videoUrl,
                'audioUrl' => $audioUrl,
                'synergize' => true,
                'model' => 'sync-1.6.0',
            ]);

        if (!$response->successful()) {
            throw new \RuntimeException('SyncLabs API error: ' . $response->body());
        }

        $data = $response->json();
        $jobId = $data['id'] ?? null;

        if (!$jobId) {
            throw new \RuntimeException('SyncLabs: No job ID returned');
        }

        // Шаг 2: Ждём результат (polling)
        return $this->waitForResult($jobId);
    }

    /**
     * Ожидание результата
     */
    protected function waitForResult(string $jobId, int $maxAttempts = 60): array
    {
        for ($i = 0; $i < $maxAttempts; $i++) {
            sleep(10); // Проверяем каждые 10 секунд

            $response = Http::withHeaders($this->getHeaders())
                ->get("{$this->baseUrl}/video/{$jobId}");

            if (!$response->successful()) {
                continue;
            }

            $data = $response->json();
            $status = $data['status'] ?? '';

            if ($status === 'COMPLETED') {
                $videoUrl = $data['videoUrl'] ?? null;
                
                if ($videoUrl) {
                    // Скачиваем и сохраняем локально
                    $videoContent = Http::timeout(120)->get($videoUrl)->body();
                    $filename = 'videos/lipsync/' . Str::uuid() . '.mp4';
                    Storage::disk('public')->put($filename, $videoContent);

                    return [
                        'url' => Storage::disk('public')->url($filename),
                        'path' => $filename,
                        'original_url' => $videoUrl,
                    ];
                }
            }

            if ($status === 'FAILED') {
                throw new \RuntimeException('SyncLabs job failed: ' . ($data['error'] ?? 'Unknown error'));
            }
        }

        throw new \RuntimeException('SyncLabs job timeout');
    }

    protected function getHeaders(): array
    {
        return [
            'x-api-key' => $this->apiKey,
            'Content-Type' => 'application/json',
        ];
    }
}