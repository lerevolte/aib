<?php

namespace App\Services\AI\Adapters;

use App\Models\AiModel;
use Generator;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class SegmindAdapter extends BaseAdapter
{
    protected function getBaseUrl(): string
    {
        return $this->baseUrl ?? 'https://api.segmind.com/v1';
    }

    protected function getHeaders(): array
    {
        return [
            'x-api-key' => $this->apiKey,
            'Content-Type' => 'application/json',
        ];
    }

    /**
     * Определяет, на какой endpoint Segmind пойдёт запрос.
     * По умолчанию — сам model_id. Но для моделей с несколькими режимами
     * (например Seedream Lite t2i vs i2i) выбирает нужный по наличию референсов.
     */
    protected function resolveModelEndpoint(AiModel $model, array $options = []): string
    {
        if ($model->model_id === 'seedream-v5-lite') {
            $hasReferences = !empty($options['reference_images']) || !empty($options['image_urls']);
            return $hasReferences
                ? 'seedream-v5-lite-image-to-image'
                : 'seedream-v5-lite-text-to-image';
        }

        return $model->model_id;
    }

    public function chat(AiModel $model, array $messages, array $options = []): array
    {
        throw new \Exception('Segmind adapter does not support chat');
    }

    public function chatStream(AiModel $model, array $messages, array $options = []): Generator
    {
        throw new \Exception('Segmind adapter does not support chat streaming');
    }

    public function generateImage(AiModel $model, string $prompt, array $options = []): array
    {
        $payload = $this->buildImagePayload($model, $prompt, $options);

        $endpoint = $this->resolveModelEndpoint($model, $options);

        \Log::info('Segmind Image Request', [
            'endpoint' => $endpoint,
            'payload_keys' => array_keys($payload),
        ]);

        $response = Http::withHeaders($this->getHeaders())
            ->timeout(600)
            ->connectTimeout(30)
            ->post("{$this->getBaseUrl()}/{$endpoint}", $payload);

        if (!$response->successful()) {
            throw new \RuntimeException('Segmind API error: ' . $response->body());
        }

        $contentType = $response->header('Content-Type') ?? '';

        if (str_contains($contentType, 'image/')) {
            $extension = str_contains($contentType, 'png') ? 'png' : 'jpg';
            return [
                'binary' => base64_encode($response->body()),
                'extension' => $extension,
                'revised_prompt' => $prompt,
            ];
        }

        $data = $response->json();

        if (isset($data['error'])) {
            throw new \RuntimeException('Segmind API error: ' . json_encode($data));
        }

        if (isset($data['image'])) {
            return ['url' => $data['image'], 'revised_prompt' => $prompt];
        }

        if (isset($data['url'])) {
            return ['url' => $data['url'], 'revised_prompt' => $prompt];
        }

        // Бинарный контент без правильного content-type
        if (strlen($response->body()) > 1000 && !str_starts_with($response->body(), '{')) {
            return [
                'binary' => base64_encode($response->body()),
                'extension' => 'png',
                'revised_prompt' => $prompt,
            ];
        }

        throw new \RuntimeException('Unexpected Segmind response: ' . substr($response->body(), 0, 500));
    }

    public function editImage(AiModel $model, string $prompt, string $imageBase64, array $options = []): array
    {
        // === Seedream 5.0 Lite (унифицированная t2i+i2i модель) ===
        if (in_array($model->model_id, ['seedream-v5-lite', 'seedream-v5-lite-image-to-image'], true)) {
            // Для Seedream Lite нужен публичный URL — сохраняем base64 во временный файл
            $tempUrl = $this->base64ToPublicUrl($imageBase64);
            $refs = $options['reference_images'] ?? [];
            array_unshift($refs, $tempUrl); // редактируемая картинка — первая
            $options['reference_images'] = array_slice($refs, 0, 10);

            $payload = $this->buildImagePayload($model, $prompt, $options);
            $endpoint = $this->resolveModelEndpoint($model, $options);

            \Log::info('Segmind Edit Request (Seedream Lite)', [
                'endpoint' => $endpoint,
                'refs_count' => count($options['reference_images']),
            ]);

            $response = Http::withHeaders($this->getHeaders())
                ->timeout(600)
                ->connectTimeout(30)
                ->post("{$this->getBaseUrl()}/{$endpoint}", $payload);

            return $this->parseImageResponse($response, $prompt);
        }

        // === Seedream 4.5 — использует image_input как массив base64 data URI ===
        if ($model->model_id === 'seedream-4.5') {
            // Редактируемая картинка идёт первым элементом в image_input
            $mainImage = "data:image/jpeg;base64,{$imageBase64}";

            $refs = [$mainImage];
            if (!empty($options['reference_images'])) {
                foreach ((array) $options['reference_images'] as $img) {
                    $b64 = $this->urlToBase64($img);
                    if ($b64) {
                        $refs[] = $b64;
                    }
                }
            }

            $payload = [
                'prompt' => $prompt,
                'size' => $options['size'] ?? '2K',
                'max_images' => (int) ($options['max_images'] ?? 1),
                'aspect_ratio' => $options['aspect_ratio'] ?? '1:1',
                'image_input' => array_slice($refs, 0, 4), // 4.5 поддерживает до 4 референсов
            ];

            \Log::info('Segmind Edit Request (Seedream 4.5)', [
                'endpoint' => $model->model_id,
                'image_input_count' => count($payload['image_input']),
            ]);

            $response = Http::withHeaders($this->getHeaders())
                ->timeout(600)
                ->connectTimeout(30)
                ->post("{$this->getBaseUrl()}/{$model->model_id}", $payload);

            return $this->parseImageResponse($response, $prompt);
        }

        // === Nano Banana / Nano Banana Pro — работает с base64 в image_urls ===
        $editModelId = in_array($model->model_id, ['nano-banana', 'nano-banana-pro'])
            ? $model->model_id
            : 'nano-banana-pro';

        $payload = [
            'prompt' => $prompt,
            'image_urls' => ["data:image/jpeg;base64,{$imageBase64}"],
        ];

        if ($editModelId === 'nano-banana-pro') {
            $payload['output_format'] = $options['output_format'] ?? 'png';
            $payload['output_resolution'] = $options['output_resolution'] ?? '2K';
        }

        // Дополнительные референсы (если есть)
        if (!empty($options['reference_images'])) {
            foreach ((array) $options['reference_images'] as $img) {
                $b64 = $this->urlToBase64($img);
                if ($b64) {
                    $payload['image_urls'][] = $b64;
                }
            }
        }

        \Log::info('Segmind Edit Request (Nano Banana)', [
            'endpoint' => $editModelId,
            'image_urls_count' => count($payload['image_urls']),
        ]);

        $response = Http::withHeaders($this->getHeaders())
            ->timeout(600)
            ->connectTimeout(30)
            ->post("{$this->getBaseUrl()}/{$editModelId}", $payload);

        return $this->parseImageResponse($response, $prompt);
    }

    /**
     * Сохраняет base64-картинку во временный файл и возвращает публичный URL.
     */
    protected function base64ToPublicUrl(string $imageBase64): string
    {
        $filename = 'temp/' . \Str::uuid() . '.jpg';
        \Storage::disk('public')->put($filename, base64_decode($imageBase64));
        return \Storage::disk('public')->url($filename);
    }

    /**
     * Единый парсер ответа image-модели.
     */
    protected function parseImageResponse($response, string $prompt): array
    {
        if (!$response->successful()) {
            throw new \RuntimeException('Segmind API error: ' . $response->body());
        }

        $contentType = $response->header('Content-Type') ?? '';

        if (str_contains($contentType, 'image/')) {
            $extension = str_contains($contentType, 'png') ? 'png' : 'jpg';
            return [
                'binary' => base64_encode($response->body()),
                'extension' => $extension,
                'revised_prompt' => $prompt,
            ];
        }

        $data = $response->json();

        if (isset($data['error'])) {
            throw new \RuntimeException('Segmind API error: ' . json_encode($data));
        }

        if (isset($data['image'])) return ['url' => $data['image'], 'revised_prompt' => $prompt];
        if (isset($data['url'])) return ['url' => $data['url'], 'revised_prompt' => $prompt];

        // Некоторые модели возвращают массив
        if (isset($data['images']) && is_array($data['images']) && !empty($data['images'][0])) {
            $first = $data['images'][0];
            $url = is_string($first) ? $first : ($first['url'] ?? null);
            if ($url) return ['url' => $url, 'revised_prompt' => $prompt];
        }

        throw new \RuntimeException('Unexpected Segmind response: ' . substr($response->body(), 0, 500));
    }

    public function generateVideo(AiModel $model, string $prompt, array $options = []): array
    {
        $payload = $this->buildVideoPayload($model, $prompt, $options);

        \Log::info('Segmind Video Request', [
            'url' => "{$this->getBaseUrl()}/{$model->model_id}",
            'has_image' => isset($payload['image_url']),
        ]);

        $response = Http::withHeaders($this->getHeaders())
            ->timeout(600)
            ->post("{$this->getBaseUrl()}/{$model->model_id}", $payload);

        \Log::info('Segmind Video Response', [
            'status' => $response->status(),
            'content_type' => $response->header('Content-Type'),
            'body_length' => strlen($response->body()),
        ]);

        if (!$response->successful()) {
            throw new \RuntimeException('Segmind API error: ' . $response->body());
        }

        $contentType = $response->header('Content-Type') ?? '';

        if (str_contains($contentType, 'video/')) {
            return [
                'binary' => base64_encode($response->body()),
                'extension' => 'mp4',
                'revised_prompt' => $prompt,
            ];
        }

        $data = $response->json();

        if (isset($data['error'])) {
            throw new \RuntimeException('Segmind API error: ' . json_encode($data));
        }

        $videoUrl = $data['video'] ?? $data['url'] ?? $data['output'] ?? $data['data'] ?? null;
        
        if ($videoUrl) {
            return ['url' => $videoUrl, 'revised_prompt' => $prompt];
        }

        // Бинарный контент
        if (strlen($response->body()) > 10000 && !str_starts_with($response->body(), '{')) {
            return [
                'binary' => base64_encode($response->body()),
                'extension' => 'mp4',
                'revised_prompt' => $prompt,
            ];
        }

        throw new \RuntimeException('Unexpected Segmind video response: ' . substr($response->body(), 0, 500));
    }

    protected function buildImagePayload(AiModel $model, string $prompt, array $options): array
    {
        $payload = ['prompt' => $prompt];

        if (isset($options['aspect_ratio'])) {
            $payload['aspect_ratio'] = $options['aspect_ratio'];
        }

        // === Seedream 5.0 Lite (t2i или i2i — выбирается по наличию референсов) ===
        if (in_array($model->model_id, ['seedream-v5-lite', 'seedream-v5-lite-image-to-image', 'seedream-v5-lite-text-to-image'], true)) {
            $payload['size'] = $options['size'] ?? '2K';
            $payload['max_images'] = (int) ($options['max_images'] ?? 1);
            $payload['optimize_prompt'] = $options['optimize_prompt'] ?? 'standard';
            $payload['watermark'] = (bool) ($options['watermark'] ?? false);

            // image_input только для i2i режима
            if (!empty($options['reference_images'])) {
                $payload['image_input'] = $this->prepareImagesForModel(
                    $options['reference_images'],
                    'url'
                );
            }

            return $payload;
        }

        // === SeeDream 4.5 ===
        if ($model->model_id === 'seedream-4.5') {
            $payload['size'] = $options['size'] ?? '2K';
            $payload['max_images'] = $options['max_images'] ?? 1;

            if (!empty($options['reference_images'])) {
                $payload['image_input'] = $this->prepareImagesForModel(
                    $options['reference_images'],
                    'base64'
                );
            }

            return $payload;
        }

        // === Nano Banana / Nano Banana Pro ===
        if (in_array($model->model_id, ['nano-banana', 'nano-banana-pro'])) {
            if ($model->model_id === 'nano-banana-pro') {
                $payload['output_format'] = $options['output_format'] ?? 'png';
                $payload['output_resolution'] = $options['output_resolution'] ?? '2K';
            }

            if (!empty($options['reference_images'])) {
                $payload['image_urls'] = $this->prepareImagesForModel(
                    $options['reference_images'],
                    'url'
                );
            }
            if (!empty($options['image_urls'])) {
                $payload['image_urls'] = $options['image_urls'];
            }

            return $payload;
        }

        return $payload;
    }

    /**
     * Подготовка изображений для модели
     * @param array $images Массив URL или путей
     * @param string $format 'url' для публичных URL, 'base64' для data URI
     */
    protected function prepareImagesForModel(array $images, string $format = 'url'): array
    {
        $result = [];
        
        foreach ($images as $image) {
            if (empty($image)) continue;
            
            if ($format === 'url') {
                // Конвертируем локальные URL в публичные HTTPS
                $publicUrl = $this->ensurePublicUrl($image);
                if ($publicUrl) {
                    $result[] = $publicUrl;
                }
            } else {
                // Конвертируем в base64
                $base64 = $this->urlToBase64($image);
                if ($base64) {
                    $result[] = $base64;
                }
            }
        }
        
        return array_slice($result, 0, 3);
    }

    /**
     * Убеждаемся что URL публичный и доступный
     */
    protected function ensurePublicUrl(string $url): ?string
    {
        // Если уже https и не наш сервер - возвращаем как есть
        if (str_starts_with($url, 'https://') && !str_contains($url, 'api.ai-aggregator.site')) {
            return $url;
        }
        
        // Локальный URL - конвертируем в публичный https
        if (str_contains($url, '/storage/') || str_contains($url, 'api.ai-aggregator.site')) {
            // Извлекаем путь
            $path = preg_replace('/.*\/storage\//', '', $url);
            return 'https://api.ai-aggregator.site/storage/' . $path;
        }
        
        // http URL - пробуем заменить на https
        if (str_starts_with($url, 'http://')) {
            return str_replace('http://', 'https://', $url);
        }
        
        return $url;
    }

    /**
     * Конвертирует URL в base64 data URI
     */
    protected function urlToBase64(string $url): ?string
    {
        try {
            // Локальный файл
            if (str_contains($url, '/storage/')) {
                $relativePath = preg_replace('/.*\/storage\//', '', $url);
                
                if (\Storage::disk('public')->exists($relativePath)) {
                    $content = \Storage::disk('public')->get($relativePath);
                    $mimeType = $this->guessMimeType($relativePath);
                    return "data:{$mimeType};base64," . base64_encode($content);
                }
            }

            // Внешний URL
            if (str_starts_with($url, 'http')) {
                $response = \Http::timeout(30)->get($url);
                if ($response->successful()) {
                    $contentType = $response->header('Content-Type') ?? 'image/jpeg';
                    return "data:{$contentType};base64," . base64_encode($response->body());
                }
            }

            return null;
        } catch (\Exception $e) {
            \Log::warning('Failed to convert URL to base64', ['url' => $url, 'error' => $e->getMessage()]);
            return null;
        }
    }

    protected function guessMimeType(string $path): string
    {
        $extension = strtolower(pathinfo($path, PATHINFO_EXTENSION));
        
        return match($extension) {
            'png' => 'image/png',
            'gif' => 'image/gif',
            'webp' => 'image/webp',
            default => 'image/jpeg',
        };
    }

    protected function buildVideoPayload(AiModel $model, string $prompt, array $options): array
    {
        // === Все модели через Segmind — у каждой свой payload ===
        return match ($model->model_id) {
            'seedance-2.0' => $this->buildSeedancePayload($prompt, $options),
            'wan2.7-i2v' => $this->buildWan27Payload($prompt, $options),
            'kling-2.6' => $this->buildKling26Payload($prompt, $options),
            'kling-3-standard-image2video' => $this->buildKling3Payload($prompt, $options),
            'kling-3-pro-image2video' => $this->buildKling3Payload($prompt, $options),
            default => $this->buildGenericVideoPayload($prompt, $options),
        };
    }

    /**
     * Fallback payload — на случай, если приедет модель с неизвестным model_id.
     */
    protected function buildGenericVideoPayload(string $prompt, array $options): array
    {
        $duration = $options['duration'] ?? 5;

        $payload = [
            'prompt' => $prompt,
            'aspect_ratio' => $options['aspect_ratio'] ?? '16:9',
            'duration' => (string) $duration,
            'cfg_scale' => (float) ($options['cfg_scale'] ?? 0.5),
            'generate_audio' => (bool) ($options['generate_audio'] ?? false),
            'negative_prompt' => $options['negative_prompt'] ?? 'no noise, no distortion, no clutter',
        ];

        if (!empty($options['image_url'])) {
            $payload['image_url'] = $this->ensurePublicUrl($options['image_url'])
                ?? $this->urlToBase64($options['image_url']);
        }

        return $payload;
    }

    /**
     * Kling 2.6 через Segmind.
     * Принимает: prompt, duration (5|10), aspect_ratio, cfg_scale, mode=pro, generate_audio, image_url (URL).
     */
    protected function buildKling26Payload(string $prompt, array $options): array
    {
        // Kling 2.6 принимает только 5 или 10 секунд
        $requestedDuration = (int) ($options['duration'] ?? 5);
        $duration = $requestedDuration >= 8 ? 10 : 5;

        $allowedRatios = ['16:9', '9:16', '1:1'];
        $aspectRatio = $options['aspect_ratio'] ?? '16:9';
        if (!in_array($aspectRatio, $allowedRatios)) {
            $aspectRatio = '16:9';
        }

        $payload = [
            'prompt' => $prompt,
            'negative_prompt' => $options['negative_prompt'] ?? 'no noise, no distortion, no clutter',
            'cfg_scale' => (float) ($options['cfg_scale'] ?? 0.8),
            'duration' => (string) $duration,
            'mode' => 'pro', // единственный допустимый mode
            'aspect_ratio' => $aspectRatio,
            'generate_audio' => (bool) ($options['generate_audio'] ?? false),
        ];

        // image_url — публичный URL (не base64)
        if (!empty($options['image_url'])) {
            $publicUrl = $this->ensurePublicUrl($options['image_url']);
            if ($publicUrl) {
                $payload['image_url'] = $publicUrl;
            }
        }

        return $payload;
    }

    /**
     * Kling 3 (Standard и Pro) через Segmind.
     * Принимает: prompt, duration (3-15), aspect_ratio, cfg_scale, generate_audio,
     *            start_image_url, end_image_url, elements[] (до 3 персонажей).
     */
    protected function buildKling3Payload(string $prompt, array $options): array
    {
        // Kling 3: duration 3-15
        $duration = (int) ($options['duration'] ?? 5);
        $duration = max(3, min(15, $duration));

        $allowedRatios = ['16:9', '9:16', '1:1'];
        $aspectRatio = $options['aspect_ratio'] ?? '16:9';
        if (!in_array($aspectRatio, $allowedRatios)) {
            $aspectRatio = '16:9';
        }

        $payload = [
            'prompt' => $prompt,
            'duration' => (string) $duration,
            'cfg_scale' => (float) ($options['cfg_scale'] ?? 0.5),
            'aspect_ratio' => $aspectRatio,
            'generate_audio' => (bool) ($options['generate_audio'] ?? true),
            'negative_prompt' => $options['negative_prompt'] ?? 'blur, distort, and low quality',
        ];

        // Стартовый кадр — это и есть изображение сцены
        if (!empty($options['image_url'])) {
            $publicUrl = $this->ensurePublicUrl($options['image_url']);
            if ($publicUrl) {
                $payload['start_image_url'] = $publicUrl;
            }
        }

        // Конечный кадр (опционально, для плавных переходов)
        if (!empty($options['end_image_url'])) {
            $endUrl = $this->ensurePublicUrl($options['end_image_url']);
            if ($endUrl) {
                $payload['end_image_url'] = $endUrl;
            }
        }

        // elements[] — референсы персонажей (до 3-х).
        // Из reference_images делаем elements формата Kling 3.
        if (!empty($options['reference_images'])) {
            $elements = [];
            foreach ((array) $options['reference_images'] as $i => $img) {
                if ($i >= 3) break; // Kling 3 принимает максимум 3 элемента
                if (empty($img)) continue;

                $publicUrl = $this->ensurePublicUrl($img);
                if ($publicUrl) {
                    $elements[] = [
                        'frontal_image_url' => $publicUrl,
                    ];
                }
            }

            if (!empty($elements)) {
                $payload['elements'] = $elements;
            }
        }

        return $payload;
    }

    /**
     * Seedance 2.0 - кинематографичное видео с аудио и до 9 референсов персонажей
     */
    protected function buildSeedancePayload(string $prompt, array $options): array
    {
        $allowedDurations = [4, 5, 6, 8, 10, 12, 15];
        $requestedDuration = (int) ($options['duration'] ?? 5);
        $duration = $this->findClosestAllowed($requestedDuration, $allowedDurations);

        $allowedRatios = ['16:9', '9:16', '1:1', '4:3', '3:4', '21:9', 'adaptive'];
        $aspectRatio = $options['aspect_ratio'] ?? '16:9';
        if (!in_array($aspectRatio, $allowedRatios)) {
            $aspectRatio = '16:9';
        }

        $payload = [
            'prompt' => $prompt,
            'aspect_ratio' => $aspectRatio,
            'duration' => $duration,
            'resolution' => $options['resolution'] ?? '720p',
            'generate_audio' => (bool) ($options['generate_audio'] ?? true),
            'seed' => isset($options['seed']) ? (int) $options['seed'] : 42,
            'return_last_frame' => (bool) ($options['return_last_frame'] ?? false),
            'reference_images' => [],
            'reference_videos' => [],
            'reference_audios' => [],
        ];

        if (!empty($options['image_url'])) {
            $publicUrl = $this->ensurePublicUrl($options['image_url']);
            if ($publicUrl) {
                $payload['first_frame_url'] = $publicUrl;
            }
        }

        // Seedance API: reference_images взаимоисключающи с first_frame_url
        if (!empty($options['reference_images'])) {
            if (!empty($payload['first_frame_url'])) {
                \Log::info('Seedance: reference_images игнорируются (конфликт с first_frame_url)', [
                    'ignored_count' => count($options['reference_images']),
                ]);
            } else {
                $refImages = [];
                foreach ((array) $options['reference_images'] as $img) {
                    if (empty($img)) continue;
                    $publicUrl = $this->ensurePublicUrl($img);
                    if ($publicUrl) {
                        $refImages[] = $publicUrl;
                    }
                }
                $payload['reference_images'] = array_slice($refImages, 0, 9);
            }
        }

        return $payload;
    }

    /**
     * Wan 2.7 Image-to-Video
     */
    protected function buildWan27Payload(string $prompt, array $options): array
    {
        $duration = (int) ($options['duration'] ?? 5);
        $duration = max(2, min(15, $duration));

        $resolution = strtoupper($options['resolution'] ?? '720P');
        if (!in_array($resolution, ['720P', '1080P'])) {
            $resolution = '720P';
        }

        $payload = [
            'prompt' => $prompt,
            'negative_prompt' => $options['negative_prompt'] ?? 'blur, distortion, artifacts, watermark, text',
            'resolution' => $resolution,
            'duration' => $duration,
        ];

        if (!empty($options['image_url'])) {
            $publicUrl = $this->ensurePublicUrl($options['image_url']);
            if ($publicUrl) {
                $payload['image'] = $publicUrl;
            }
        }

        if (!empty($options['last_frame_url'])) {
            $payload['last_frame'] = $this->ensurePublicUrl($options['last_frame_url']);
        }

        if (!empty($options['audio_url'])) {
            $payload['audio_url'] = $this->ensurePublicUrl($options['audio_url']);
        }

        if (isset($options['seed'])) {
            $payload['seed'] = (int) $options['seed'];
        }

        return $payload;
    }

    protected function findClosestAllowed(int $value, array $allowed): int
    {
        $closest = $allowed[0];
        $minDiff = abs($value - $closest);

        foreach ($allowed as $v) {
            $diff = abs($value - $v);
            if ($diff < $minDiff) {
                $minDiff = $diff;
                $closest = $v;
            }
        }

        return $closest;
    }


    /**
     * Подготавливает массив изображений как base64 data URI
     */
    protected function prepareImagesAsBase64(array $images): array
    {
        $result = [];
        
        foreach ($images as $image) {
            if (empty($image)) continue;
            
            $base64 = $this->urlToBase64($image);
            if ($base64) {
                $result[] = $base64;
            }
        }
        
        return array_slice($result, 0, 3);
    }

}