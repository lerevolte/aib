<?php

namespace App\Services;

use App\Models\AiModel;
use App\Models\Chat;
use App\Models\ChatMessage;
use App\Models\User;
use App\Services\AI\AiAdapterFactory;
use Illuminate\Support\Facades\DB;

class ChatService
{
    public function __construct(
        private AiAdapterFactory $adapterFactory,
        private BalanceService $balanceService
    ) {}

    public function createChat(User $user, AiModel $model, ?string $title = null, array $settings = []): Chat
    {
        return Chat::create([
            'user_id' => $user->id,
            'ai_model_id' => $model->id,
            'title' => $title,
            'settings' => $settings,
        ]);
    }

    public function sendMessage(Chat $chat, string $content, array $settings = []): array
    {
        $user = $chat->user;
        $model = $chat->aiModel;
        $provider = $model->provider;

        // Check if user has enough credits (estimate)
        $estimatedCost = $model->calculateTextCredits(1000, 500);
        if (!$user->hasEnoughCredits($estimatedCost)) {
            throw new \RuntimeException('Insufficient credits');
        }

        // Save user message
        $userMessage = ChatMessage::create([
            'chat_id' => $chat->id,
            'role' => 'user',
            'content' => $content,
        ]);

        // Get context messages
        $contextMessages = $chat->getContextMessages(20);
        
        // Add system message if exists in chat settings
        $messages = [];
        if (!empty($chat->settings['system_prompt'])) {
            $messages[] = [
                'role' => 'system',
                'content' => $chat->settings['system_prompt'],
            ];
        }
        $messages = array_merge($messages, $contextMessages);

        // Get adapter and send request
        $adapter = $this->adapterFactory->make($provider);
        
        $mergedSettings = array_merge(
            $model->default_settings ?? [],
            $chat->settings ?? [],
            $settings
        );

        try {
            $response = $adapter->chat($model, $messages, $mergedSettings);
        } catch (\Exception $e) {
            // Delete user message on failure
            $userMessage->delete();
            throw $e;
        }

        // Calculate and deduct credits
        $creditsUsed = $model->calculateTextCredits(
            $response['input_tokens'],
            $response['output_tokens']
        );

        $transaction = $this->balanceService->deductCredits(
            $user,
            $creditsUsed,
            'credit_usage',
            "Chat with {$model->name}",
            $chat,
            [
                'model_id' => $model->id,
                'input_tokens' => $response['input_tokens'],
                'output_tokens' => $response['output_tokens'],
            ]
        );

        if (!$transaction) {
            $userMessage->delete();
            throw new \RuntimeException('Failed to deduct credits');
        }

        // Save assistant message
        $assistantMessage = ChatMessage::create([
            'chat_id' => $chat->id,
            'role' => 'assistant',
            'content' => $response['content'],
            'input_tokens' => $response['input_tokens'],
            'output_tokens' => $response['output_tokens'],
            'credits_used' => $creditsUsed,
            'metadata' => [
                'finish_reason' => $response['finish_reason'] ?? null,
            ],
        ]);

        // Update chat title if first message
        if ($chat->messages()->count() <= 2 && empty($chat->title)) {
            $chat->update([
                'title' => $this->generateTitle($content),
            ]);
        }

        return [
            'user_message' => $userMessage,
            'assistant_message' => $assistantMessage,
            'credits_used' => $creditsUsed,
            'balance' => $user->fresh()->credit_balance,
        ];
    }

    public function streamMessage(Chat $chat, string $content, array $settings = []): \Generator
    {
        $user = $chat->user;
        $model = $chat->aiModel;
        $provider = $model->provider;

        if (!$model->supports_streaming) {
            throw new \RuntimeException('Model does not support streaming');
        }

        // Check credits
        $estimatedCost = $model->calculateTextCredits(1000, 500);
        if (!$user->hasEnoughCredits($estimatedCost)) {
            throw new \RuntimeException('Insufficient credits');
        }

        // Save user message
        $userMessage = ChatMessage::create([
            'chat_id' => $chat->id,
            'role' => 'user',
            'content' => $content,
        ]);

        // Get context
        $contextMessages = $chat->getContextMessages(20);
        $messages = [];
        if (!empty($chat->settings['system_prompt'])) {
            $messages[] = [
                'role' => 'system',
                'content' => $chat->settings['system_prompt'],
            ];
        }
        $messages = array_merge($messages, $contextMessages);

        $adapter = $this->adapterFactory->make($provider);
        $mergedSettings = array_merge(
            $model->default_settings ?? [],
            $chat->settings ?? [],
            $settings
        );

        $fullContent = '';
        
        try {
            foreach ($adapter->chatStream($model, $messages, $mergedSettings) as $chunk) {
                $fullContent .= $chunk['content'];
                yield $chunk;
            }
        } catch (\Exception $e) {
            $userMessage->delete();
            throw $e;
        }

        // Estimate tokens (rough calculation)
        $inputTokens = (int) (strlen(json_encode($messages)) / 4);
        $outputTokens = (int) (strlen($fullContent) / 4);

        $creditsUsed = $model->calculateTextCredits($inputTokens, $outputTokens);

        $this->balanceService->deductCredits(
            $user,
            $creditsUsed,
            'credit_usage',
            "Chat with {$model->name}",
            $chat,
            [
                'model_id' => $model->id,
                'input_tokens' => $inputTokens,
                'output_tokens' => $outputTokens,
                'estimated' => true,
            ]
        );

        // Save assistant message
        ChatMessage::create([
            'chat_id' => $chat->id,
            'role' => 'assistant',
            'content' => $fullContent,
            'input_tokens' => $inputTokens,
            'output_tokens' => $outputTokens,
            'credits_used' => $creditsUsed,
        ]);

        // Update title
        if ($chat->messages()->count() <= 2 && empty($chat->title)) {
            $chat->update(['title' => $this->generateTitle($content)]);
        }
    }

    private function generateTitle(string $content): string
    {
        $title = mb_substr($content, 0, 50);
        if (mb_strlen($content) > 50) {
            $title .= '...';
        }
        return $title;
    }
}