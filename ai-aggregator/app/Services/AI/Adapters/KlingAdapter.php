<?php

namespace App\Services\AI\Adapters;

use App\Models\AiModel;
use Generator;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Firebase\JWT\JWT;

class KlingAdapter extends BaseAdapter
{
    protected string $accessKey;
    protected string $secretKey;

    public function __construct()
    {
        $this->accessKey = config('services.kling.access_key');
        $this->secretKey = config('services.kling.secret_key');
        $this->baseUrl = config('services.kling.base_url', 'https://api-singapore.klingai.com');
    }

    protected function getBaseUrl(): string
    {
        return $this->baseUrl;
    }

    /**
     * Генерация JWT токена для авторизации
     */
    protected function generateToken(): string
    {
        $now = time();
        
        $payload = [
            'iss' => $this->accessKey,
            'exp' => $now + 1800, // 30 минут
            'nbf' => $now - 5,
        ];

        return JWT::encode($payload, $this->secretKey, 'HS256');
    }

    protected function getHeaders(): array
    {
        return [
            'Authorization' => 'Bearer ' . $this->generateToken(),
            'Content-Type' => 'application/json',
        ];
    }

    public function chat(AiModel $model, array $messages, array $options = []): array
    {
        throw new \Exception('Kling adapter does not support chat');
    }

    public function chatStream(AiModel $model, array $messages, array $options = []): Generator
    {
        throw new \Exception('Kling adapter does not support chat streaming');
    }

    public function generateImage(AiModel $model, string $prompt, array $options = []): array
    {
        $payload = [
            'model_name' => $this->getModelName($model, 'image'),
            'prompt' => $prompt,
            'negative_prompt' => $options['negative_prompt'] ?? '',
            'n' => 1,
            'aspect_ratio' => $this->mapAspectRatio($options['aspect_ratio'] ?? '16:9'),
        ];

        \Log::info('Kling Image Request', ['payload' => $payload]);

        $response = Http::withHeaders($this->getHeaders())
            ->timeout(300)
            ->post("{$this->baseUrl}/v1/images/generations", $payload);

        if (!$response->successful()) {
            \Log::error('Kling Image Error', ['response' => $response->body()]);
            throw new \RuntimeException('Kling API error: ' . $response->body());
        }

        $data = $response->json();
        
        if (isset($data['code']) && $data['code'] !== 0) {
            throw new \RuntimeException('Kling API error: ' . ($data['message'] ?? 'Unknown error'));
        }

        $taskId = $data['data']['task_id'] ?? null;
        
        if (!$taskId) {
            throw new \RuntimeException('No task_id in Kling response');
        }

        // Polling для получения результата
        return $this->pollImageResult($taskId);
    }

    public function generateVideo(AiModel $model, string $prompt, array $options = []): array
    {
        $modelName = $this->getModelName($model, 'video');
        $duration = $options['duration'] ?? '5';
        
        $payload = [
            'model_name' => $modelName,
            'prompt' => $prompt,
            'negative_prompt' => $options['negative_prompt'] ?? '',
            'duration' => (string) $duration,
            'aspect_ratio' => $this->mapAspectRatio($options['aspect_ratio'] ?? '16:9'),
            'cfg_scale' => $options['cfg_scale'] ?? 0.5,
        ];

        // Image-to-Video
        if (!empty($options['image_url'])) {
            $imageUrl = $this->ensurePublicUrl($options['image_url']);
            $payload['image'] = $imageUrl;
            
            \Log::info('Kling Image-to-Video', ['image_url' => $imageUrl]);
        }

        \Log::info('Kling Video Request', [
            'model' => $modelName,
            'duration' => $duration,
            'has_image' => !empty($options['image_url']),
        ]);

        $endpoint = !empty($options['image_url']) 
            ? "{$this->baseUrl}/v1/videos/image2video"
            : "{$this->baseUrl}/v1/videos/text2video";

        $response = Http::withHeaders($this->getHeaders())
            ->timeout(600)
            ->post($endpoint, $payload);

        if (!$response->successful()) {
            \Log::error('Kling Video Error', ['response' => $response->body()]);
            throw new \RuntimeException('Kling API error: ' . $response->body());
        }

        $data = $response->json();

        \Log::info('Kling Video Response', ['data' => $data]);

        if (isset($data['code']) && $data['code'] !== 0) {
            throw new \RuntimeException('Kling API error: ' . ($data['message'] ?? 'Unknown error'));
        }

        $taskId = $data['data']['task_id'] ?? null;

        if (!$taskId) {
            throw new \RuntimeException('No task_id in Kling response');
        }

        // Polling для получения результата
        return $this->pollVideoResult($taskId);
    }

    /**
     * Polling для результата изображения
     */
    protected function pollImageResult(string $taskId, int $maxAttempts = 60): array
    {
        $attempt = 0;

        while ($attempt < $maxAttempts) {
            sleep(5);
            $attempt++;

            $response = Http::withHeaders($this->getHeaders())
                ->get("{$this->baseUrl}/v1/images/generations/{$taskId}");

            if (!$response->successful()) {
                continue;
            }

            $data = $response->json();
            $status = $data['data']['task_status'] ?? '';

            \Log::info('Kling Image Poll', [
                'task_id' => $taskId,
                'attempt' => $attempt,
                'status' => $status,
            ]);

            if ($status === 'succeed') {
                $images = $data['data']['task_result']['images'] ?? [];
                if (!empty($images[0]['url'])) {
                    return [
                        'url' => $images[0]['url'],
                        'task_id' => $taskId,
                    ];
                }
            }

            if ($status === 'failed') {
                $message = $data['data']['task_status_msg'] ?? 'Generation failed';
                throw new \RuntimeException('Kling generation failed: ' . $message);
            }
        }

        throw new \RuntimeException('Kling image generation timeout');
    }

    /**
     * Polling для результата видео
     */
    protected function pollVideoResult(string $taskId, int $maxAttempts = 120): array
    {
        $attempt = 0;

        while ($attempt < $maxAttempts) {
            sleep(10);
            $attempt++;

            $response = Http::withHeaders($this->getHeaders())
                ->get("{$this->baseUrl}/v1/videos/text2video/{$taskId}");

            if (!$response->successful()) {
                // Попробуем endpoint для image2video
                $response = Http::withHeaders($this->getHeaders())
                    ->get("{$this->baseUrl}/v1/videos/image2video/{$taskId}");
                
                if (!$response->successful()) {
                    continue;
                }
            }

            $data = $response->json();
            $status = $data['data']['task_status'] ?? '';

            \Log::info('Kling Video Poll', [
                'task_id' => $taskId,
                'attempt' => $attempt,
                'status' => $status,
            ]);

            if ($status === 'succeed') {
                $videos = $data['data']['task_result']['videos'] ?? [];
                if (!empty($videos[0]['url'])) {
                    $videoUrl = $videos[0]['url'];
                    
                    // Сохраняем видео локально
                    $localUrl = $this->saveVideoFromUrl($videoUrl);
                    
                    return [
                        'url' => $localUrl,
                        'original_url' => $videoUrl,
                        'task_id' => $taskId,
                        'duration' => $videos[0]['duration'] ?? null,
                    ];
                }
            }

            if ($status === 'failed') {
                $message = $data['data']['task_status_msg'] ?? 'Generation failed';
                throw new \RuntimeException('Kling video generation failed: ' . $message);
            }
        }

        throw new \RuntimeException('Kling video generation timeout');
    }

    /**
     * Сохранение видео из URL
     */
    protected function saveVideoFromUrl(string $url): string
    {
        $response = Http::timeout(300)->get($url);

        if (!$response->successful()) {
            throw new \RuntimeException('Failed to download video from Kling');
        }

        $filename = 'videos/' . \Str::uuid() . '.mp4';
        Storage::disk('public')->put($filename, $response->body());

        return Storage::disk('public')->url($filename);
    }

    /**
     * Преобразование локального пути в публичный URL
     */
    protected function ensurePublicUrl(string $url): string
    {
        if (str_starts_with($url, 'http')) {
            // Заменяем локальный домен на публичный
            $url = str_replace(
                ['http://localhost', 'http://127.0.0.1'],
                config('app.url'),
                $url
            );
            return $url;
        }

        if (str_starts_with($url, '/storage/')) {
            return config('app.url') . $url;
        }

        return $url;
    }

    /**
     * Получение имени модели для API
     */
    protected function getModelName(AiModel $model, string $type): string
    {
        // Маппинг slug -> API model name
        $mapping = [
            'kling-2.6' => 'kling-v1-6',
            'kling-3.0' => 'kling-v2',
            'kling-1.6' => 'kling-v1-6',
            'kling-1.5' => 'kling-v1-5',
        ];

        return $mapping[$model->slug] ?? $model->model_id ?? 'kling-v1-6';
    }

    /**
     * Маппинг aspect ratio
     */
    protected function mapAspectRatio(string $ratio): string
    {
        $mapping = [
            '16:9' => '16:9',
            '9:16' => '9:16',
            '1:1' => '1:1',
            '4:3' => '4:3',
            '3:4' => '3:4',
            '21:9' => '21:9',
            '9:21' => '9:21',
        ];

        return $mapping[$ratio] ?? '16:9';
    }
}