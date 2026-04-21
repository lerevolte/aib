<?php

namespace App\Services\AI\Contracts;

use App\Models\AiModel;

interface AiAdapterInterface
{
    public function chat(AiModel $model, array $messages, array $options = []): array;

    public function chatStream(AiModel $model, array $messages, array $options = []): \Generator;

    public function generateImage(AiModel $model, string $prompt, array $options = []): array;

    public function editImage(AiModel $model, string $prompt, string $imageBase64, array $options = []): array;

    public function generateVideo(AiModel $model, string $prompt, array $options = []): array;
}