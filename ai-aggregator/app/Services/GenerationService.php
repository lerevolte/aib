<?php

namespace App\Services;

use App\Models\AiModel;
use App\Services\AI\AiAdapterFactory;

class GenerationService
{
    public function __construct(
        protected ImageStorageService $imageStorage
    ) {}

    public function generateImage(AiModel $model, string $prompt, array $settings = []): array
    {
        $adapter = AiAdapterFactory::make($model->provider);

        $options = array_merge($model->default_settings ?? [], $settings);

        $result = $adapter->generateImage($model, $prompt, $options);

        // Обработка бинарного ответа
        if (isset($result['binary'])) {
            $localUrl = $this->imageStorage->saveFromBase64(
                $result['binary'],
                'generations',
                $result['extension'] ?? 'png'
            );
            $result['url'] = $localUrl;
            unset($result['binary']);
        } elseif (!empty($result['url'])) {
            $localUrl = $this->imageStorage->saveFromUrl($result['url']);
            $result['url'] = $localUrl;
        }

        return $result;
    }

    public function editImage(AiModel $model, string $prompt, string $imageBase64, array $settings = []): array
    {
        $adapter = AiAdapterFactory::make($model->provider);

        $options = array_merge($model->default_settings ?? [], $settings);

        $result = $adapter->editImage($model, $prompt, $imageBase64, $options);

        if (isset($result['binary'])) {
            $localUrl = $this->imageStorage->saveFromBase64(
                $result['binary'],
                'generations',
                $result['extension'] ?? 'png'
            );
            $result['url'] = $localUrl;
            unset($result['binary']);
        } elseif (!empty($result['url'])) {
            $localUrl = $this->imageStorage->saveFromUrl($result['url']);
            $result['url'] = $localUrl;
        }

        return $result;
    }

    public function generateVideo(AiModel $model, string $prompt, array $settings = []): array
    {
        $adapter = AiAdapterFactory::make($model->provider);

        $options = array_merge($model->default_settings ?? [], $settings);

        $result = $adapter->generateVideo($model, $prompt, $options);

        if (isset($result['binary'])) {
            $localUrl = $this->saveVideo(
                base64_decode($result['binary']),
                $result['extension'] ?? 'mp4'
            );
            $result['url'] = $localUrl;
            unset($result['binary']);
        } elseif (!empty($result['url'])) {
            $localUrl = $this->saveVideoFromUrl($result['url']);
            $result['url'] = $localUrl;
        }

        return $result;
    }

    protected function saveVideo(string $data, string $extension = 'mp4'): string
    {
        $filename = 'videos/' . \Str::uuid() . '.' . $extension;
        \Storage::disk('public')->put($filename, $data);
        return \Storage::disk('public')->url($filename);
    }

    protected function saveVideoFromUrl(string $url): string
    {
        $response = \Http::timeout(120)->get($url);
        if (!$response->successful()) {
            throw new \Exception('Failed to download video');
        }
        return $this->saveVideo($response->body(), 'mp4');
    }
}