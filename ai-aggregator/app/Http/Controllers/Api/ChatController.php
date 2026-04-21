<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiModel;
use App\Models\Chat;
use App\Services\ChatService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Symfony\Component\HttpFoundation\StreamedResponse;

class ChatController extends Controller
{
    public function __construct(
        private ChatService $chatService
    ) {}

    /**
     * List user's chats
     */
    public function index(Request $request): JsonResponse
    {
        $chats = $request->user()
            ->chats()
            ->with('aiModel:id,name,slug')
            ->orderByDesc('updated_at')
            ->paginate(20);

        return response()->json($chats);
    }

    /**
     * Create new chat
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'model_slug' => 'required|string|exists:ai_models,slug',
            'title' => 'nullable|string|max:255',
            'system_prompt' => 'nullable|string|max:4000',
            'settings' => 'nullable|array',
        ]);

        $model = AiModel::where('slug', $validated['model_slug'])
            ->where('is_active', true)
            ->where('category', 'chat')
            ->firstOrFail();

        $settings = $validated['settings'] ?? [];
        if (!empty($validated['system_prompt'])) {
            $settings['system_prompt'] = $validated['system_prompt'];
        }

        $chat = $this->chatService->createChat(
            $request->user(),
            $model,
            $validated['title'] ?? null,
            $settings
        );

        return response()->json([
            'chat' => $chat->load('aiModel:id,name,slug'),
        ], 201);
    }

    /**
     * Get chat with messages
     */
    public function show(Request $request, Chat $chat): JsonResponse
    {
        if ($chat->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $chat->load(['aiModel:id,name,slug', 'messages' => function ($query) {
            $query->orderBy('created_at', 'asc');
        }]);

        return response()->json([
            'chat' => $chat,
        ]);
    }

    /**
     * Send message to chat
     */
    public function sendMessage(Request $request, Chat $chat): JsonResponse
    {
        if ($chat->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'content' => 'required|string|max:32000',
            'settings' => 'nullable|array',
        ]);

        try {
            $result = $this->chatService->sendMessage(
                $chat,
                $validated['content'],
                $validated['settings'] ?? []
            );

            return response()->json([
                'user_message' => $result['user_message'],
                'assistant_message' => $result['assistant_message'],
                'credits_used' => $result['credits_used'],
                'balance' => $result['balance'],
            ]);
        } catch (\RuntimeException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Stream message response
     */
    public function streamMessage(Request $request, Chat $chat): StreamedResponse
    {
        if ($chat->user_id !== $request->user()->id) {
            abort(403);
        }

        $validated = $request->validate([
            'content' => 'required|string|max:32000',
            'settings' => 'nullable|array',
        ]);

        return response()->stream(function () use ($chat, $validated) {
            try {
                foreach ($this->chatService->streamMessage(
                    $chat,
                    $validated['content'],
                    $validated['settings'] ?? []
                ) as $chunk) {
                    echo "data: " . json_encode($chunk) . "\n\n";
                    ob_flush();
                    flush();
                }
                echo "data: [DONE]\n\n";
                ob_flush();
                flush();
            } catch (\Exception $e) {
                echo "data: " . json_encode(['error' => $e->getMessage()]) . "\n\n";
                ob_flush();
                flush();
            }
        }, 200, [
            'Content-Type' => 'text/event-stream',
            'Cache-Control' => 'no-cache',
            'Connection' => 'keep-alive',
            'X-Accel-Buffering' => 'no',
        ]);
    }

    /**
     * Update chat
     */
    public function update(Request $request, Chat $chat): JsonResponse
    {
        if ($chat->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'title' => 'nullable|string|max:255',
            'is_favorite' => 'nullable|boolean',
            'settings' => 'nullable|array',
        ]);

        $chat->update($validated);

        return response()->json([
            'chat' => $chat->fresh(),
        ]);
    }

    /**
     * Delete chat
     */
    public function destroy(Request $request, Chat $chat): JsonResponse
    {
        if ($chat->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $chat->delete();

        return response()->json([
            'message' => 'Chat deleted',
        ]);
    }
}