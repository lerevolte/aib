<?php

namespace App\Services\AI\Adapters;

use App\Models\AiModel;
use Generator;
use Illuminate\Support\Facades\Http;

class OpenAiAdapter extends BaseAdapter
{
    protected function getBaseUrl(): string
    {
        return $this->baseUrl ?? 'https://api.openai.com/v1';
    }

    protected function getHeaders(): array
    {
        return [
            'Authorization' => "Bearer {$this->apiKey}",
            'Content-Type' => 'application/json',
        ];
    }

    protected function client()
    {
        return Http::baseUrl($this->getBaseUrl())
            ->withHeaders($this->getHeaders())
            ->timeout(300);
    }

    public function chat(AiModel $model, array $messages, array $options = []): array
    {
        $maxTokensParam = $model->max_tokens_param ?? 'max_tokens';

        $payload = [
            'model' => $model->model_id,
            'messages' => $messages,
            'temperature' => $options['temperature'] ?? 0.7,
            $maxTokensParam => $options['max_tokens'] ?? $model->max_tokens ?? 2048,
        ];

        $response = $this->client()->post('/chat/completions', $payload);

        if (!$response->successful()) {
            throw new \RuntimeException('OpenAI API error: ' . $response->body());
        }

        $data = $response->json();

        return [
            'content' => $data['choices'][0]['message']['content'],
            'input_tokens' => $data['usage']['prompt_tokens'],
            'output_tokens' => $data['usage']['completion_tokens'],
            'finish_reason' => $data['choices'][0]['finish_reason'],
        ];
    }

    public function chatStream(AiModel $model, array $messages, array $options = []): Generator
    {
        $maxTokensParam = $model->max_tokens_param ?? 'max_tokens';

        $payload = [
            'model' => $model->model_id,
            'messages' => $messages,
            'temperature' => $options['temperature'] ?? 0.7,
            $maxTokensParam => $options['max_tokens'] ?? $model->max_tokens ?? 2048,
            'stream' => true,
        ];

        $response = Http::baseUrl($this->getBaseUrl())
            ->withHeaders($this->getHeaders())
            ->withOptions(['stream' => true])
            ->timeout(300)
            ->post('/chat/completions', $payload);

        $body = $response->getBody();

        while (!$body->eof()) {
            $line = $body->read(1024);

            foreach (explode("\n", $line) as $chunk) {
                $chunk = trim($chunk);

                if (empty($chunk) || $chunk === 'data: [DONE]') {
                    continue;
                }

                if (str_starts_with($chunk, 'data: ')) {
                    $json = json_decode(substr($chunk, 6), true);

                    if (isset($json['choices'][0]['delta']['content'])) {
                        yield [
                            'content' => $json['choices'][0]['delta']['content'],
                            'finish_reason' => $json['choices'][0]['finish_reason'] ?? null,
                        ];
                    }
                }
            }
        }
    }

    public function generateImage(AiModel $model, string $prompt, array $options = []): array
    {
        $payload = [
            'model' => $model->model_id,
            'prompt' => $prompt,
            'n' => $options['n'] ?? 1,
            'size' => $options['size'] ?? '1024x1024',
            'quality' => $options['quality'] ?? 'standard',
            'style' => $options['style'] ?? 'vivid',
        ];

        $response = $this->client()->post('/images/generations', $payload);

        if (!$response->successful()) {
            throw new \RuntimeException('OpenAI API error: ' . $response->body());
        }

        $data = $response->json();

        return [
            'url' => $data['data'][0]['url'],
            'revised_prompt' => $data['data'][0]['revised_prompt'] ?? $prompt,
        ];
    }
}