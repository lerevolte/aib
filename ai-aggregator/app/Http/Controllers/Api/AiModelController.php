<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\AiModel;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class AiModelController extends Controller
{
    /**
     * List all active models
     */
    public function index(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'category' => 'nullable|string|in:chat,image,video,audio',
        ]);

        $query = AiModel::where('is_active', true)
            ->with('provider:id,name,slug')
            ->orderBy('sort_order');

        if (!empty($validated['category'])) {
            $query->where('category', $validated['category']);
        }

        $models = $query->get();

        // Group by category
        $grouped = $models->groupBy('category');

        return response()->json([
            'models' => $models,
            'grouped' => $grouped,
        ]);
    }

    /**
     * Get model details
     */
    public function show(AiModel $aiModel): JsonResponse
    {
        if (!$aiModel->is_active) {
            return response()->json(['message' => 'Model not available'], 404);
        }

        return response()->json([
            'model' => $aiModel->load('provider:id,name,slug'),
        ]);
    }

    /**
     * Estimate cost for generation
     */
    public function estimateCost(Request $request, AiModel $aiModel): JsonResponse
    {
        $validated = $request->validate([
            'input_tokens' => 'nullable|integer|min:0',
            'output_tokens' => 'nullable|integer|min:0',
            'settings' => 'nullable|array',
        ]);

        if ($aiModel->category === 'chat') {
            $credits = $aiModel->calculateTextCredits(
                $validated['input_tokens'] ?? 1000,
                $validated['output_tokens'] ?? 500
            );
        } else {
            $credits = $aiModel->calculateGenerationCredits(
                $validated['settings'] ?? []
            );
        }

        return response()->json([
            'estimated_credits' => $credits,
            'model' => $aiModel->only([
                'id', 'name', 'slug', 'category',
                'capabilities', 'default_settings', 'settings_schema',
            ]),
        ]);
    }
}