<?php

namespace App\Services\AI\Adapters;

use App\Models\AiModel;
use Generator;
use Illuminate\Support\Facades\Http;

class AnthropicAdapter extends BaseAdapter
{
    protected function getBaseUrl(): string
    {
        return $this->baseUrl ?? 'https://api.anthropic.com/v1';
    }

    protected function getHeaders(): array
    {
        return [
            'x-api-key' => $this->apiKey,
            'anthropic-version' => '2023-06-01',
            'Content-Type' => 'application/json',
        ];
    }

    protected function client()
    {
        return Http::baseUrl($this->getBaseUrl())
            ->withHeaders($this->getHeaders())
            ->timeout(120);
    }

    public function chat(AiModel $model, array $messages, array $options = []): array
    {
        $maxTokensParam = $model->max_tokens_param ?? 'max_tokens';

        $payload = [
            'model' => $model->model_id,
            'messages' => $messages,
            $maxTokensParam => $options['max_tokens'] ?? $model->max_tokens ?? 4096,
        ];

        if (isset($options['system'])) {
            $payload['system'] = $options['system'];
        }

        if (isset($options['temperature'])) {
            $payload['temperature'] = $options['temperature'];
        }

        $response = $this->client()->post('/messages', $payload);

        if (!$response->successful()) {
            throw new \RuntimeException('Anthropic API error: ' . $response->body());
        }

        $data = $response->json();

        return [
            'content' => $data['content'][0]['text'] ?? '',
            'input_tokens' => $data['usage']['input_tokens'] ?? 0,
            'output_tokens' => $data['usage']['output_tokens'] ?? 0,
            'finish_reason' => $data['stop_reason'] ?? null,
        ];
    }

    public function chatStream(AiModel $model, array $messages, array $options = []): Generator
    {
        $maxTokensParam = $model->max_tokens_param ?? 'max_tokens';

        $payload = [
            'model' => $model->model_id,
            'messages' => $messages,
            $maxTokensParam => $options['max_tokens'] ?? $model->max_tokens ?? 4096,
            'stream' => true,
        ];

        if (isset($options['system'])) {
            $payload['system'] = $options['system'];
        }

        $response = Http::baseUrl($this->getBaseUrl())
            ->withHeaders($this->getHeaders())
            ->withOptions(['stream' => true])
            ->timeout(120)
            ->post('/messages', $payload);

        $body = $response->getBody();

        while (!$body->eof()) {
            $line = $body->read(1024);

            foreach (explode("\n", $line) as $chunk) {
                $chunk = trim($chunk);

                if (empty($chunk)) {
                    continue;
                }

                if (str_starts_with($chunk, 'data: ')) {
                    $json = json_decode(substr($chunk, 6), true);

                    if (isset($json['type']) && $json['type'] === 'content_block_delta') {
                        if (isset($json['delta']['text'])) {
                            yield [
                                'content' => $json['delta']['text'],
                                'finish_reason' => null,
                            ];
                        }
                    }

                    if (isset($json['type']) && $json['type'] === 'message_stop') {
                        yield [
                            'content' => '',
                            'finish_reason' => 'stop',
                        ];
                    }
                }
            }
        }
    }
}