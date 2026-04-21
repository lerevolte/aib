<?php

namespace App\Services\AI;

use App\Models\AiProvider;
use App\Services\AI\Contracts\AiAdapterInterface;
use App\Services\AI\Adapters\OpenAiAdapter;
use App\Services\AI\Adapters\AnthropicAdapter;
use App\Services\AI\Adapters\SegmindAdapter;
use App\Services\AI\Adapters\WaveSpeedAdapter;

class AiAdapterFactory
{
    public static function make(AiProvider $provider): AiAdapterInterface
    {
        $apiKey = $provider->api_key;
        $baseUrl = $provider->api_base_url;

        return match ($provider->slug) {
            'openai' => new OpenAiAdapter($apiKey, $baseUrl),
            'anthropic' => new AnthropicAdapter($apiKey, $baseUrl),
            'segmind', 'kling' => new SegmindAdapter($apiKey, $baseUrl),
            'wavespeed' => new WaveSpeedAdapter($apiKey, $baseUrl),
            default => throw new \Exception("Unknown provider: {$provider->slug}"),
        };
    }
}