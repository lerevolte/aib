<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiModel;
use App\Models\Generation;
use App\Services\GenerationService;
use App\Services\ImageStorageService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class GenerationController extends Controller
{
    public function __construct(
        private GenerationService $generationService,
        protected ImageStorageService $imageStorage
    ) {}

    /**
     * List user's generations
     */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'type' => 'nullable|string|in:image,video,audio',
            'status' => 'nullable|string|in:pending,processing,completed,failed',
            'favorite' => 'nullable|boolean',
            'per_page' => 'nullable|integer|min:1|max:100',
        ]);

        $query = $request->user()
            ->generations()
            ->with('aiModel:id,name,slug')
            ->orderByDesc('created_at');

        if (!empty($validated['type'])) {
            $query->where('type', $validated['type']);
        }

        if (!empty($validated['status'])) {
            $query->where('status', $validated['status']);
        }

        if (isset($validated['favorite'])) {
            $query->where('is_favorite', $validated['favorite']);
        }

        // По умолчанию только completed — не возвращаем failed/processing в галерею
        if (empty($validated['status'])) {
            $query->where('status', 'completed');
        }

        $perPage = (int) ($validated['per_page'] ?? 20);

        return response()->json($query->paginate($perPage));
    }


    /**
     * Generate image
     */
    public function generateImage(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'model_slug' => 'required|string|exists:ai_models,slug',
            'prompt' => 'required|string|max:4000',
            'negative_prompt' => 'nullable|string|max:2000',
            'size' => 'nullable|string',
            'quality' => 'nullable|string',
            'settings' => 'nullable|array',
        ]);

        $model = AiModel::where('slug', $validated['model_slug'])
            ->where('is_active', true)
            ->where('category', 'image')
            ->firstOrFail();

        $settings = $validated['settings'] ?? [];
        if (!empty($validated['size'])) {
            $settings['size'] = $validated['size'];
        }
        if (!empty($validated['quality'])) {
            $settings['quality'] = $validated['quality'];
        }
        if (!empty($validated['negative_prompt'])) {
            $settings['negative_prompt'] = $validated['negative_prompt'];
        }

        $user = $request->user();
        $credits = $model->calculateGenerationCredits($settings);

        if (!$user->hasEnoughCredits($credits)) {
            return response()->json([
                'message' => 'Недостаточно кредитов',
                'required' => $credits,
                'balance' => $user->credit_balance,
            ], 402);
        }

        $generation = Generation::create([
            'user_id' => $user->id,
            'ai_model_id' => $model->id,
            'type' => 'image',
            'prompt' => $validated['prompt'],
            'negative_prompt' => $validated['negative_prompt'] ?? null,
            'settings' => $settings,
            'status' => 'processing',
        ]);

        try {
            $result = $this->generationService->generateImage(
                $model,
                $validated['prompt'],
                $settings
            );

            $generation->update([
                'status' => 'completed',
                'result_url' => $result['url'],
                'credits_used' => $credits,
                'completed_at' => now(),
            ]);

            app(\App\Services\BalanceService::class)->deductCredits(
                $user,
                $credits,
                'credit_usage',
                "Генерация изображения: {$model->name}",
                $generation
            );

            return response()->json([
                'generation' => $generation->fresh()->load('aiModel:id,name,slug'),
                'balance' => $user->fresh()->credit_balance,
            ], 201);

        } catch (\Exception $e) {
            $generation->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * Редактирование изображения
     */
    public function editImage(Request $request)
    {
        $validated = $request->validate([
            'model_slug' => 'required|string',
            'prompt' => 'required|string|max:4000',
            'image' => 'required|string', // base64
            'settings' => 'nullable|array',
        ]);

        $user = $request->user();
        $model = AiModel::where('slug', $validated['model_slug'])
            ->where('category', 'image')
            ->where('is_active', true)
            ->firstOrFail();

        // Проверяем что модель поддерживает редактирование
        $capabilities = $model->capabilities ?? [];

        // Защита от случая, когда capabilities хранится как JSON-строка без cast
        if (is_string($capabilities)) {
            $capabilities = json_decode($capabilities, true) ?? [];
        }

        if (!is_array($capabilities) || !in_array('image_editing', $capabilities)) {
            // Используем модель по умолчанию для редактирования
            $model = AiModel::where('slug', 'nano-banana-pro')
                ->where('is_active', true)
                ->first();
            
            if (!$model) {
                return response()->json([
                    'message' => 'No model available for image editing'
                ], 400);
            }
        }

        // Рассчитываем стоимость
        $credits = $model->calculateGenerationCredits($validated['settings'] ?? []);

        if (!$user->hasEnoughCredits($credits)) {
            return response()->json([
                'message' => 'Недостаточно кредитов',
                'required' => $credits,
                'balance' => $user->credit_balance,
            ], 402);
        }

        // Создаём запись генерации
        $generation = Generation::create([
            'user_id' => $user->id,
            'ai_model_id' => $model->id,
            'type' => 'image',
            'prompt' => $validated['prompt'],
            'settings' => $validated['settings'] ?? [],
            'status' => 'processing',
        ]);

        try {
            $result = $this->generationService->editImage(
                $model,
                $validated['prompt'],
                $validated['image'],
                $validated['settings'] ?? []
            );

            $generation->update([
                'status' => 'completed',
                'result_url' => $result['url'],
                'credits_used' => $credits,
                'completed_at' => now(),
            ]);

            // Списываем кредиты
            app(\App\Services\BalanceService::class)->deductCredits(
                $user,
                $credits,
                'credit_usage',
                "Редактирование изображения: {$model->name}",
                $generation
            );

            return response()->json([
                'generation' => $generation->fresh()->load('aiModel'),
                'balance' => $user->fresh()->credit_balance,
            ]);

        } catch (\Exception $e) {
            $generation->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Ошибка редактирования: ' . $e->getMessage(),
            ], 500);
        }
    }

    /**
     * Get generation details
     */
    public function show(Request $request, Generation $generation): JsonResponse
    {
        if ($generation->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        return response()->json([
            'generation' => $generation->load('aiModel:id,name,slug'),
        ]);
    }

    /**
     * Update generation (favorite, etc.)
     */
    public function update(Request $request, Generation $generation): JsonResponse
    {
        if ($generation->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'is_favorite' => 'nullable|boolean',
        ]);

        $generation->update($validated);

        return response()->json([
            'generation' => $generation->fresh(),
        ]);
    }

    /**
     * Delete generation
     */
    public function destroy(Request $request, Generation $generation): JsonResponse
    {
        if ($generation->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        if ($generation->result_url) {
            $this->imageStorage->delete($generation->result_url);
        }

        $generation->delete();

        return response()->json([
            'message' => 'Generation deleted',
        ]);
    }

    /**
     * Get available image models
     */
    public function imageModels(): JsonResponse
    {
        $models = AiModel::where('category', 'image')
            ->where('is_active', true)
            ->with('provider:id,name,slug')
            ->orderBy('sort_order')
            ->get([
                'id', 'ai_provider_id', 'name', 'slug', 'model_id',
                'description', 'price_per_generation', 'markup_multiplier',
                'capabilities', 'default_settings', 'settings_schema',
            ]);

        return response()->json([
            'models' => $models,
        ]);
    }


    /**
     * Список моделей для видео
     */
    public function videoModels(): JsonResponse
    {
        $models = AiModel::with('provider')
            ->where('category', 'video')
            ->where('is_active', true)
            ->orderBy('sort_order')
            ->get([
                'id', 'ai_provider_id', 'name', 'slug', 'model_id',
                'description', 'price_per_generation', 'markup_multiplier',
                'capabilities', 'default_settings', 'settings_schema',
            ]);

        return response()->json([
            'models' => $models,
        ]);
    }

    /**
     * Генерация видео
     */
    public function generateVideo(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'model_slug' => 'required|string',
            'prompt' => 'required|string|max:10000',
            'settings' => 'nullable|array',
        ]);

        $user = $request->user();
        $model = AiModel::where('slug', $validated['model_slug'])
            ->where('category', 'video')
            ->where('is_active', true)
            ->firstOrFail();

        $credits = $model->calculateGenerationCredits($validated['settings'] ?? []);

        if (!$user->hasEnoughCredits($credits)) {
            return response()->json([
                'message' => 'Недостаточно кредитов',
                'required' => $credits,
                'balance' => $user->credit_balance,
            ], 402);
        }

        $generation = Generation::create([
            'user_id' => $user->id,
            'ai_model_id' => $model->id,
            'type' => 'video',
            'prompt' => $validated['prompt'],
            'settings' => $validated['settings'] ?? [],
            'status' => 'processing',
        ]);

        try {
            $result = $this->generationService->generateVideo(
                $model,
                $validated['prompt'],
                $validated['settings'] ?? []
            );

            $generation->update([
                'status' => 'completed',
                'result_url' => $result['url'],
                'credits_used' => $credits,
                'completed_at' => now(),
            ]);

            app(\App\Services\BalanceService::class)->deductCredits(
                $user,
                $credits,
                'credit_usage',
                "Генерация видео: {$model->name}",
                $generation
            );

            return response()->json([
                'generation' => $generation->fresh()->load('aiModel'),
                'balance' => $user->fresh()->credit_balance,
            ]);

        } catch (\Exception $e) {
            $generation->update([
                'status' => 'failed',
                'error_message' => $e->getMessage(),
            ]);

            return response()->json([
                'message' => 'Ошибка генерации: ' . $e->getMessage(),
            ], 500);
        }
    }
}