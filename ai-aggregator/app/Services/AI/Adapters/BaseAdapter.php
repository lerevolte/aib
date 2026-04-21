<?php

namespace App\Services\AI\Adapters;

use App\Models\AiModel;
use App\Services\AI\Contracts\AiAdapterInterface;

abstract class BaseAdapter implements AiAdapterInterface
{
    public function __construct(
        protected string $apiKey,
        protected ?string $baseUrl = null
    ) {}

    public function generateImage(AiModel $model, string $prompt, array $options = []): array
    {
        throw new \Exception('Image generation is not supported by this adapter');
    }

    public function editImage(AiModel $model, string $prompt, string $imageBase64, array $options = []): array
    {
        throw new \Exception('Image editing is not supported by this adapter');
    }

    public function generateVideo(AiModel $model, string $prompt, array $options = []): array
    {
        throw new \Exception('Video generation is not supported by this adapter');
    }
}