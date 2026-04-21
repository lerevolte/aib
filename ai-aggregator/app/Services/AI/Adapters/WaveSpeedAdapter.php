<?php

namespace App\Services\AI\Adapters;

use App\Models\AiModel;
use Generator;
use Illuminate\Support\Facades\Http;

class WaveSpeedAdapter extends BaseAdapter
{
    /**
     * Маппинг наших slug / model_id → путь endpoint-а в WaveSpeed.
     * Ключ — значение из AiModel.model_id или AiModel.slug.
     * Значение — массив с двумя путями: [t2i/t2v, i2i/i2v].
     * Если путь один — оба элемента совпадают.
     */
    protected array $endpointMap = [
        'seedream-v5-lite' => [
            't' => 'bytedance/seedream-v5.0-lite',
            'i' => 'bytedance/seedream-v5.0-lite/edit',
        ],
        'seedream-4.5' => [
            't' => 'bytedance/seedream-v4.5',
            'i' => 'bytedance/seedream-v4.5/edit',
        ],
        'seedance-2.0' => [
            't' => 'bytedance/seedance-2.0/text-to-video',
            'i' => 'bytedance/seedance-2.0/image-to-video',
        ],
        'wan2.7-i2v' => [
            't' => 'alibaba/wan-2.7/text-to-video',
            'i' => 'alibaba/wan-2.7/image-to-video',
        ],
    ];

    protected function getBaseUrl(): string
    {
        return $this->baseUrl ?? 'https://api.wavespeed.ai/api/v3';
    }

    protected function getHeaders(): array
    {
        return [
            'Authorization' => 'Bearer ' . $this->apiKey,
            'Content-Type' => 'application/json',
        ];
    }

    public function chat(AiModel $model, array $messages, array $options = []): array
    {
        throw new \Exception('WaveSpeed adapter does not support chat');
    }

    public function chatStream(AiModel $model, array $messages, array $options = []): Generator
    {
        throw new \Exception('WaveSpeed adapter does not support streaming');
    }

    public function generateImage(AiModel $model, string $prompt, array $options = []): array
    {
        $hasInput = !empty($options['reference_images']) || !empty($options['image_url']) || !empty($options['image_urls']);
        $endpoint = $this->resolveEndpoint($model, $hasInput ? 'i' : 't');

        $payload = $this->buildImagePayload($model, $prompt, $options);

        \Log::info('WaveSpeed Image Request', [
            'endpoint' => $endpoint,
            'payload_keys' => array_keys($payload),
        ]);

        return $this->submitAndPoll($endpoint, $payload, 'image');
    }

    public function editImage(AiModel $model, string $prompt, string $imageBase64, array $options = []): array
    {
        // Для edit-эндпойнтов WaveSpeed нужен публичный URL редактируемой картинки
        $tempUrl = $this->base64ToPublicUrl($imageBase64);

        $refs = $options['reference_images'] ?? [];
        array_unshift($refs, $tempUrl);
        $options['reference_images'] = array_slice($refs, 0, 10);

        $endpoint = $this->resolveEndpoint($model, 'i');
        $payload = $this->buildImagePayload($model, $prompt, $options);

        \Log::info('WaveSpeed Edit Request', [
            'endpoint' => $endpoint,
        ]);

        return $this->submitAndPoll($endpoint, $payload, 'image');
    }

    public function generateVideo(AiModel $model, string $prompt, array $options = []): array
    {
        $hasImage = !empty($options['image_url']);
        $endpoint = $this->resolveEndpoint($model, $hasImage ? 'i' : 't');

        $payload = $this->buildVideoPayload($model, $prompt, $options);

        \Log::info('WaveSpeed Video Request', [
            'endpoint' => $endpoint,
            'payload_keys' => array_keys($payload),
        ]);

        return $this->submitAndPoll($endpoint, $payload, 'video');
    }

    /**
     * Определяет endpoint по модели.
     * $mode = 't' (text-input) или 'i' (image/refs input)
     */
    protected function resolveEndpoint(AiModel $model, string $mode = 't'): string
    {
        $key = $model->model_id ?? $model->slug;

        if (isset($this->endpointMap[$key])) {
            return $this->endpointMap[$key][$mode] ?? $this->endpointMap[$key]['t'];
        }

        // Fallback — предполагаем, что model_id уже содержит полный путь
        return ltrim($key, '/');
    }

    /**
     * Сборка payload для изображений.
     * Форматы у разных ByteDance-моделей почти одинаковые.
     */
    protected function buildImagePayload(AiModel $model, string $prompt, array $options): array
    {
        $payload = ['prompt' => $prompt];
        $payload['enable_safety_checker'] = false;
        $payload['safety_checker'] = false;

        // Размер/ratio
        if (!empty($options['aspect_ratio'])) {
            $payload['size'] = $options['aspect_ratio']; // в WaveSpeed поле называется size в некоторых моделях
            $payload['aspect_ratio'] = $options['aspect_ratio'];
        }

        // Разрешение (Seedream: width+height)
        if (!empty($options['width'])) {
            $payload['width'] = (int) $options['width'];
        }
        if (!empty($options['height'])) {
            $payload['height'] = (int) $options['height'];
        }

        // Seed
        if (isset($options['seed'])) {
            $payload['seed'] = (int) $options['seed'];
        }

        // Референсы/input-картинки
        if (!empty($options['reference_images'])) {
            $urls = [];
            foreach ((array) $options['reference_images'] as $img) {
                if (empty($img)) continue;
                $urls[] = $this->ensurePublicUrl($img);
            }
            // WaveSpeed принимает массив public URL
            $payload['images'] = array_values(array_filter($urls));
        }

        return $payload;
    }

    /**
     * Сборка payload для видео.
     */
    protected function buildVideoPayload(AiModel $model, string $prompt, array $options): array
    {
        $payload = ['prompt' => $prompt];
        $payload['enable_safety_checker'] = false;
        $payload['safety_checker'] = false;

        // Duration (ByteDance Seedance 2.0)
        if (isset($options['duration'])) {
            $payload['duration'] = (int) $options['duration'];
        }

        // Resolution (Seedance: 480p/720p/1080p, Wan: 720P/1080P)
        if (!empty($options['resolution'])) {
            $payload['resolution'] = strtolower($options['resolution']);
        }

        // Aspect ratio (Seedance)
        if (!empty($options['aspect_ratio'])) {
            $payload['aspect_ratio'] = $options['aspect_ratio'];
        }

        // Seed
        if (isset($options['seed'])) {
            $payload['seed'] = (int) $options['seed'];
        }

        // Generate audio
        if (isset($options['generate_audio'])) {
            $payload['generate_audio'] = (bool) $options['generate_audio'];
        }

        // Image → используется в i2v endpoint-ах
        if (!empty($options['image_url'])) {
            $publicUrl = $this->ensurePublicUrl($options['image_url']);
            if ($publicUrl) {
                $payload['image'] = $publicUrl;
            }
        }

        // Референсы персонажей (Seedance до 9)
        if (!empty($options['reference_images'])) {
            $urls = [];
            foreach ((array) $options['reference_images'] as $img) {
                if (empty($img)) continue;
                $publicUrl = $this->ensurePublicUrl($img);
                if ($publicUrl) $urls[] = $publicUrl;
            }
            if (!empty($urls)) {
                $payload['reference_images'] = array_slice($urls, 0, 9);
            }
        }

        // Audio URL (Wan 2.7 для LipSync)
        if (!empty($options['audio_url'])) {
            $payload['audio'] = $this->ensurePublicUrl($options['audio_url']);
        }

        // Negative prompt
        if (!empty($options['negative_prompt'])) {
            $payload['negative_prompt'] = $options['negative_prompt'];
        }

        return $payload;
    }

    /**
     * Отправляет задачу и ждёт результата через polling.
     */
    protected function submitAndPoll(string $endpoint, array $payload, string $type): array
    {
        $submitUrl = "{$this->getBaseUrl()}/{$endpoint}";

        $response = Http::withHeaders($this->getHeaders())
            ->timeout(60)
            ->post($submitUrl, $payload);

        if (!$response->successful()) {
            \Log::error('WaveSpeed submit error', ['response' => $response->body()]);
            throw new \RuntimeException('WaveSpeed API error: ' . $response->body());
        }

        $data = $response->json()['data'] ?? [];
        $taskId = $data['id'] ?? null;

        if (!$taskId) {
            throw new \RuntimeException('WaveSpeed: no task id in response');
        }

        return $this->pollResult($taskId, $type);
    }

    /**
     * Опрашивает задачу каждые N секунд до готовности.
     */
    protected function pollResult(string $taskId, string $type, int $maxAttempts = 180): array
    {
        $interval = $type === 'video' ? 5 : 2;
        $attempt = 0;

        $resultUrl = "{$this->getBaseUrl()}/predictions/{$taskId}/result";

        while ($attempt < $maxAttempts) {
            sleep($interval);
            $attempt++;

            $response = Http::withHeaders($this->getHeaders())->get($resultUrl);

            if (!$response->successful()) {
                continue;
            }

            $data = $response->json()['data'] ?? [];
            $status = $data['status'] ?? '';

            \Log::debug('WaveSpeed poll', [
                'task_id' => $taskId,
                'attempt' => $attempt,
                'status' => $status,
            ]);

            if ($status === 'completed') {
                $outputs = $data['outputs'] ?? [];
                $url = is_array($outputs) && !empty($outputs[0]) ? $outputs[0] : null;

                if (!$url) {
                    throw new \RuntimeException('WaveSpeed: no outputs');
                }

                return ['url' => $url, 'task_id' => $taskId];
            }

            if ($status === 'failed') {
                $err = $data['error'] ?? 'Unknown error';
                throw new \RuntimeException('WaveSpeed generation failed: ' . $err);
            }
        }

        throw new \RuntimeException('WaveSpeed polling timeout');
    }

    /**
     * Преобразует локальный URL в публичный.
     */
    protected function ensurePublicUrl(?string $url): ?string
    {
        if (empty($url)) return null;

        if (str_starts_with($url, 'https://')) {
            return $url;
        }

        if (str_starts_with($url, 'http://')) {
            return str_replace('http://', 'https://', $url);
        }

        if (str_starts_with($url, '/storage/')) {
            return rtrim(config('app.url'), '/') . $url;
        }

        return $url;
    }

    /**
     * Сохраняет base64 во временный файл и возвращает публичный URL.
     */
    protected function base64ToPublicUrl(string $imageBase64): string
    {
        $filename = 'temp/' . \Str::uuid() . '.jpg';
        \Storage::disk('public')->put($filename, base64_decode($imageBase64));
        return \Storage::disk('public')->url($filename);
    }
}