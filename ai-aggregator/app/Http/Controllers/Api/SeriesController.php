<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\Series;
use App\Models\SeriesCharacter;
use App\Models\SeriesEpisode;
use App\Models\SeriesScene;
use App\Models\AiModel;
use App\Services\SeriesService;
use App\Services\MusicService;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Http;

class SeriesController extends Controller
{
    public function __construct(
        protected SeriesService $seriesService
    ) {}

    // === SERIES ===

    public function index(Request $request): JsonResponse
    {
        $series = $request->user()
            ->series()
            ->withCount(['episodes', 'characters'])
            ->orderBy('updated_at', 'desc')
            ->paginate(12);

        return response()->json(['series' => $series]);
    }

    /**
     * Создание сериала с идеей
     */
    public function store(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'idea' => 'required|string|min:10',
            'planned_episodes' => 'nullable|integer|min:1|max:20',
            'scenes_per_episode' => 'nullable|integer|min:3|max:15',
            'style' => 'nullable|string',
            'aspect_ratio' => 'nullable|string',
        ]);

        $series = $request->user()->series()->create([
            'title' => 'Новый сериал',
            'idea' => $validated['idea'],
            'planned_episodes' => $validated['planned_episodes'] ?? 5,
            'scenes_per_episode' => $validated['scenes_per_episode'] ?? 5,
            'style' => $validated['style'] ?? 'cinematic realistic',
            'aspect_ratio' => $validated['aspect_ratio'] ?? '16:9',
            'status' => 'draft',
        ]);

        return response()->json([
            'series' => $series,
        ], 201);
    }

    /**
     * Генерация концепта
     */
    public function generateConcept(Request $request, Series $series): JsonResponse
    {
        if ($series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'model_slug' => 'required|string',
        ]);

        $chatModel = AiModel::where('slug', $validated['model_slug'])->firstOrFail();
        $user = $request->user();

        try {
            $conceptData = $this->seriesService->generateConcept($series, $chatModel, $user);
            $series = $this->seriesService->applyConcept($series, $conceptData);

            return response()->json([
                'series' => $series->load(['characters', 'episodes.scenes']),
                'concept' => $conceptData,
                'balance' => $user->fresh()->credit_balance,
            ]);
        } catch (\Exception $e) {
            \Log::error('Concept generation failed', [
                'series_id' => $series->id,
                'model' => $validated['model_slug'],
                'error' => $e->getMessage(),
                'trace' => $e->getTraceAsString(),
            ]);
            
            return response()->json(['message' => 'Ошибка генерации: ' . $e->getMessage()], 500);
        }
    }

    /**
     * Регенерация эпизодов
     */
    public function regenerateEpisodes(Request $request, Series $series): JsonResponse
    {
        if ($series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'model_slug' => 'required|string',
        ]);

        $chatModel = AiModel::where('slug', $validated['model_slug'])->firstOrFail();
        $user = $request->user();

        try {
            $this->seriesService->regenerateEpisodes($series, $chatModel, $user);

            return response()->json([
                'series' => $series->fresh(['characters', 'episodes.scenes']),
                'balance' => $user->fresh()->credit_balance,
            ]);
        } catch (\Exception $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }
    }

    /**
     * Подтверждение персонажей (переход к production)
     */
    public function confirmCharacters(Request $request, Series $series): JsonResponse
    {
        if ($series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $series->update(['status' => 'production']);

        return response()->json([
            'series' => $series->fresh(['characters', 'episodes.scenes']),
        ]);
    }

    public function show(Request $request, Series $series): JsonResponse
    {
        if ($series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $series->load(['characters', 'episodes.scenes']);

        return response()->json(['series' => $series]);
    }

    public function update(Request $request, Series $series): JsonResponse
    {
        if ($series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'title' => 'sometimes|string|max:255',
            'description' => 'nullable|string',
            'genre' => 'nullable|string|max:100',
            'style' => 'nullable|string|max:100',
            'aspect_ratio' => 'nullable|string|in:16:9,9:16,1:1',
            'status' => 'nullable|string|in:draft,in_progress,completed',
        ]);

        $series->update($validated);

        return response()->json(['series' => $series]);
    }

    public function destroy(Request $request, Series $series): JsonResponse
    {
        if ($series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $series->delete();

        return response()->json(['message' => 'Deleted']);
    }

    // === CHARACTERS ===

    public function storeCharacter(Request $request, Series $series): JsonResponse
    {
        if ($series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'name' => 'required|string|max:255',
            'description' => 'nullable|string',
            'appearance' => 'nullable|string',
            'personality' => 'nullable|string',
        ]);

        $character = $series->characters()->create($validated);

        return response()->json(['character' => $character], 201);
    }

    public function updateCharacter(Request $request, SeriesCharacter $character): JsonResponse
    {
        if ($character->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'name' => 'sometimes|string|max:255',
            'description' => 'nullable|string',
            'appearance' => 'nullable|string',
            'personality' => 'nullable|string',
        ]);

        $character->update($validated);

        return response()->json(['character' => $character]);
    }

    public function generateCharacterImage(Request $request, SeriesCharacter $character): JsonResponse
    {
        if ($character->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'model_slug' => 'required|string',
        ]);

        $model = AiModel::where('slug', $validated['model_slug'])
            ->where('category', 'image')
            ->where('is_active', true)
            ->firstOrFail();

        $user = $request->user();
        $credits = $model->calculateGenerationCredits([]);

        if (!$user->hasEnoughCredits($credits)) {
            return response()->json(['message' => 'Недостаточно кредитов'], 402);
        }

        $result = $this->seriesService->generateCharacterImage($character, $model, $user);

        return response()->json([
            'character' => $character->fresh(),
            'image_url' => $result['url'],
            'balance' => $user->fresh()->credit_balance,
        ]);
    }

    public function destroyCharacter(Request $request, SeriesCharacter $character): JsonResponse
    {
        if ($character->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $character->delete();

        return response()->json(['message' => 'Deleted']);
    }

    // === EPISODES ===

    public function storeEpisode(Request $request, Series $series): JsonResponse
    {
        if ($series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'title' => 'required|string|max:255',
            'synopsis' => 'nullable|string',
        ]);

        $episodeNumber = $series->episodes()->max('episode_number') + 1;

        $episode = $series->episodes()->create([
            ...$validated,
            'episode_number' => $episodeNumber,
        ]);

        return response()->json(['episode' => $episode], 201);
    }

    public function showEpisode(Request $request, SeriesEpisode $episode): JsonResponse
    {
        if ($episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $episode->load(['scenes.characters', 'series.characters']);

        return response()->json(['episode' => $episode]);
    }

    public function generateScript(Request $request, SeriesEpisode $episode): JsonResponse
    {
        if ($episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'model_slug' => 'required|string',
        ]);

        $model = AiModel::where('slug', $validated['model_slug'])
            ->where('category', 'chat')
            ->where('is_active', true)
            ->firstOrFail();

        $user = $request->user();

        // Проверяем баланс
        $estimatedCredits = 0.05; // примерная стоимость
        if (!$user->hasEnoughCredits($estimatedCredits)) {
            return response()->json(['message' => 'Недостаточно кредитов'], 402);
        }

        try {
            $scriptData = $this->seriesService->generateScript($episode, $model, $user);
            $this->seriesService->createScenesFromScript($episode, $scriptData);

            return response()->json([
                'episode' => $episode->fresh()->load('scenes.characters'),
                'script' => $scriptData,
                'balance' => $user->fresh()->credit_balance,
            ]);
        } catch (\Exception $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }
    }

    // === SCENES ===

    public function storeScene(Request $request, SeriesEpisode $episode): JsonResponse
    {
        if ($episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'description' => 'required|string',
            'title' => 'nullable|string|max:255',
            'dialogue' => 'nullable|string',
            'action' => 'nullable|string',
            'location' => 'nullable|string',
            'time_of_day' => 'nullable|string',
            'mood' => 'nullable|string',
            'duration_seconds' => 'nullable|integer|min:1|max:30',
            'character_ids' => 'nullable|array',
        ]);

        $sceneNumber = $episode->scenes()->max('scene_number') + 1;

        $scene = $episode->scenes()->create([
            ...\Arr::except($validated, ['character_ids']),
            'scene_number' => $sceneNumber,
        ]);

        if (!empty($validated['character_ids'])) {
            $scene->characters()->attach($validated['character_ids']);
        }

        return response()->json(['scene' => $scene->load('characters')], 201);
    }

    public function updateScene(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'title' => 'nullable|string|max:255',
            'description' => 'nullable|string',
            'dialogue' => 'nullable|string',
            'action' => 'nullable|string',
            'camera_direction' => 'nullable|string',
            'location' => 'nullable|string',
            'time_of_day' => 'nullable|string',
            'mood' => 'nullable|string',
            'duration_seconds' => 'nullable|integer|min:1|max:60',
            'image_prompt' => 'nullable|string',
            'video_prompt' => 'nullable|string',
            'scene_image_url' => 'nullable|string',
            'scene_video_url' => 'nullable|string',
            'voice_audio_url' => 'nullable|string',
            'music_audio_url' => 'nullable|string',
            'lipsync_video_url' => 'nullable|string',
            'final_scene_url' => 'nullable|string',
        ]);

        // Явно устанавливаем null для полей, которые пришли как null
        $updateData = [];
        foreach ($validated as $key => $value) {
            if ($request->has($key)) {
                $updateData[$key] = $value;
            }
        }

        $scene->update($updateData);

        return response()->json(['scene' => $scene->fresh()]);
    }

    /**
     * Генерация изображения для сцены
     */
    public function generateSceneImage(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'model_slug' => 'required|string',
            'reference_scene_id' => 'nullable|integer|exists:series_scenes,id',
            'reference_image_url' => 'nullable|string',
        ]);

        $imageModel = AiModel::where('slug', $validated['model_slug'])->firstOrFail();
        $user = $request->user();

        // Сохраняем референс
        $referenceImageUrl = null;
        
        if (!empty($validated['reference_scene_id'])) {
            $refScene = SeriesScene::find($validated['reference_scene_id']);
            if ($refScene && $refScene->scene_image_url) {
                $referenceImageUrl = $refScene->scene_image_url;
                $scene->update(['reference_scene_id' => $validated['reference_scene_id']]);
            }
        } elseif (!empty($validated['reference_image_url'])) {
            $referenceImageUrl = $validated['reference_image_url'];
            $scene->update(['reference_image_url' => $validated['reference_image_url']]);
        }

        try {
            $result = $this->seriesService->generateSceneImage($scene, $imageModel, $user, $referenceImageUrl);

            return response()->json([
                'scene' => $scene->fresh(),
                'balance' => $user->fresh()->credit_balance,
            ]);
        } catch (\Exception $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }
    }

    /**
     * Загрузка референса для сцены
     */
    public function uploadSceneReference(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'image' => 'required|string', // base64
        ]);

        $imageData = base64_decode($validated['image']);
        $filename = 'series/references/' . \Str::uuid() . '.jpg';
        
        \Storage::disk('public')->put($filename, $imageData);
        $url = \Storage::disk('public')->url($filename);

        $scene->update([
            'reference_image_url' => $url,
            'reference_scene_id' => null,
        ]);

        return response()->json([
            'scene' => $scene->fresh(),
            'reference_url' => $url,
        ]);
    }

    public function generateSceneVideo(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'model_slug' => 'required|string',
            'duration' => 'nullable|integer|in:5,10',
        ]);

        $videoModel = AiModel::where('slug', $validated['model_slug'])->firstOrFail();
        $user = $request->user();

        // Обновляем duration если передан
        if (isset($validated['duration'])) {
            $scene->update(['duration_seconds' => $validated['duration']]);
        }

        try {
            $result = $this->seriesService->generateSceneVideo($scene->fresh(), $videoModel, $user);

            return response()->json([
                'scene' => $scene->fresh(),
                'balance' => $user->fresh()->credit_balance,
            ]);
        } catch (\Exception $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }
    }

    public function destroyScene(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $scene->delete();

        return response()->json(['message' => 'Deleted']);
    }

    /**
     * Загрузка изображения для сцены
     */
    public function uploadSceneImage(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'image' => 'required|string', // base64
        ]);

        $url = $this->seriesService->uploadSceneImage($scene, $validated['image']);

        return response()->json([
            'scene' => $scene->fresh(),
            'image_url' => $url,
        ]);
    }

    /**
     * Обновление порядка сцен
     */
    public function reorderScenes(Request $request, SeriesEpisode $episode): JsonResponse
    {
        if ($episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'scene_ids' => 'required|array',
            'scene_ids.*' => 'integer|exists:series_scenes,id',
        ]);

        foreach ($validated['scene_ids'] as $index => $sceneId) {
            SeriesScene::where('id', $sceneId)
                ->where('episode_id', $episode->id)
                ->update(['scene_number' => $index + 1]);
        }

        return response()->json([
            'episode' => $episode->fresh()->load('scenes.characters'),
        ]);
    }

    // === MERGE ===

    public function mergeEpisode(Request $request, SeriesEpisode $episode): JsonResponse
    {
        if ($episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        try {
            $videoUrl = $this->seriesService->mergeEpisodeVideos($episode);

            return response()->json([
                'episode' => $episode->fresh(),
                'video_url' => $videoUrl,
            ]);
        } catch (\Exception $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }
    }

    /**
     * Получить список голосов ElevenLabs
     */
    public function getVoices(Request $request): JsonResponse
    {
        try {
            $apiKey = config('services.elevenlabs.api_key');
            
            if (empty($apiKey)) {
                // Возвращаем дефолтные голоса если нет API ключа
                return response()->json([
                    'voices' => [
                        ['voice_id' => 'EXAVITQu4vr4xnSDxMaL', 'name' => 'Sarah (Female)', 'labels' => ['gender' => 'female', 'age' => 'young', 'accent' => 'american']],
                        ['voice_id' => 'TX3LPaxmHKxFdv7VOQHJ', 'name' => 'Liam (Male)', 'labels' => ['gender' => 'male', 'age' => 'young', 'accent' => 'american']],
                        ['voice_id' => 'pFZP5JQG7iQjIQuC4Bku', 'name' => 'Lily (Female)', 'labels' => ['gender' => 'female', 'age' => 'middle', 'accent' => 'british']],
                        ['voice_id' => 'onwK4e9ZLuTAKqWW03F9', 'name' => 'Daniel (Male)', 'labels' => ['gender' => 'male', 'age' => 'middle', 'accent' => 'british']],
                        ['voice_id' => 'XB0fDUnXU5powFXDhCwa', 'name' => 'Charlotte (Female)', 'labels' => ['gender' => 'female', 'age' => 'middle', 'accent' => 'swedish']],
                        ['voice_id' => 'iP95p4xoKVk53GoZ742B', 'name' => 'Chris (Male)', 'labels' => ['gender' => 'male', 'age' => 'middle', 'accent' => 'american']],
                    ],
                ]);
            }

            $response = \Http::withHeaders([
                'xi-api-key' => $apiKey,
            ])->get('https://api.elevenlabs.io/v1/voices');

            if (!$response->successful()) {
                return response()->json([
                    'voices' => [
                        ['voice_id' => 'EXAVITQu4vr4xnSDxMaL', 'name' => 'Sarah (Female)', 'labels' => ['gender' => 'female', 'age' => 'young']],
                        ['voice_id' => 'TX3LPaxmHKxFdv7VOQHJ', 'name' => 'Liam (Male)', 'labels' => ['gender' => 'male', 'age' => 'young']],
                        ['voice_id' => 'pFZP5JQG7iQjIQuC4Bku', 'name' => 'Lily (Female)', 'labels' => ['gender' => 'female', 'age' => 'middle']],
                        ['voice_id' => 'onwK4e9ZLuTAKqWW03F9', 'name' => 'Daniel (Male)', 'labels' => ['gender' => 'male', 'age' => 'middle']],
                    ],
                ]);
                //throw new \Exception('ElevenLabs API error: ' . $response->body());
            }

            $voices = $response->json()['voices'] ?? [];
            
            // Форматируем ответ
            $formattedVoices = array_map(function ($voice) {
                return [
                    'voice_id' => $voice['voice_id'],
                    'name' => $voice['name'],
                    'labels' => $voice['labels'] ?? [],
                    'preview_url' => $voice['preview_url'] ?? null,
                ];
            }, $voices);

            return response()->json(['voices' => $formattedVoices]);
        } catch (\Exception $e) {
            \Log::error('Failed to get voices', ['error' => $e->getMessage()]);
            
            // Возвращаем дефолтные голоса при ошибке
            return response()->json([
                'voices' => [
                    ['voice_id' => 'EXAVITQu4vr4xnSDxMaL', 'name' => 'Sarah (Female)', 'labels' => ['gender' => 'female', 'age' => 'young']],
                    ['voice_id' => 'TX3LPaxmHKxFdv7VOQHJ', 'name' => 'Liam (Male)', 'labels' => ['gender' => 'male', 'age' => 'young']],
                    ['voice_id' => 'pFZP5JQG7iQjIQuC4Bku', 'name' => 'Lily (Female)', 'labels' => ['gender' => 'female', 'age' => 'middle']],
                    ['voice_id' => 'onwK4e9ZLuTAKqWW03F9', 'name' => 'Daniel (Male)', 'labels' => ['gender' => 'male', 'age' => 'middle']],
                ],
            ]);
        }
    }

    /**
     * Установить голос персонажу
     */
    public function setCharacterVoice(Request $request, SeriesCharacter $character): JsonResponse
    {
        if ($character->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'voice_id' => 'required|string',
            'voice_settings' => 'nullable|array',
        ]);

        $character->update([
            'elevenlabs_voice_id' => $validated['voice_id'],
            'voice_settings' => $validated['voice_settings'] ?? null,
        ]);

        return response()->json(['character' => $character]);
    }

    /**
     * Генерация озвучки для сцены
     */
    public function generateSceneVoice(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $user = $request->user();

        try {
            $result = $this->seriesService->generateVoiceOver($scene, $user);

            return response()->json([
                'scene' => $scene->fresh(),
                'audio_url' => $result['url'],
                'balance' => $user->fresh()->credit_balance,
            ]);
        } catch (\Exception $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }
    }

    /**
     * Добавить музыку к сцене
     */
    public function addSceneMusic(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'style' => 'nullable|string',
            'audio' => 'nullable|string',
        ]);

        // Удаление музыки
        if (empty($validated['style']) && empty($validated['audio'])) {
            $scene->update(['music_audio_url' => null]);
            return response()->json(['scene' => $scene->fresh()]);
        }

        try {
            if (!empty($validated['audio'])) {
                $result = $this->seriesService->uploadCustomMusic($scene, $validated['audio']);
            } else {
                $result = $this->seriesService->addBackgroundMusic($scene, $validated['style']);
            }

            return response()->json([
                'scene' => $scene->fresh(),
                'music_url' => $result['url'],
            ]);
        } catch (\Exception $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }
    }

    /**
     * Генерация LipSync
     */
    public function generateSceneLipSync(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $user = $request->user();

        try {
            $result = $this->seriesService->generateLipSync($scene, $user);

            return response()->json([
                'scene' => $scene->fresh(),
                'lipsync_url' => $result['url'],
                'balance' => $user->fresh()->credit_balance,
            ]);
        } catch (\Exception $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }
    }

    /**
     * Сборка финального видео сцены
     */
    public function buildFinalScene(Request $request, SeriesScene $scene): JsonResponse
    {
        if ($scene->episode->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        try {
            $finalUrl = $this->seriesService->buildFinalScene($scene);

            return response()->json([
                'scene' => $scene->fresh(),
                'final_url' => $finalUrl,
            ]);
        } catch (\Exception $e) {
            return response()->json(['message' => $e->getMessage()], 500);
        }
    }

    /**
     * Получить стили музыки
     */
    public function getMusicStyles(): JsonResponse
    {
        $musicService = app(MusicService::class);
        return response()->json(['styles' => $musicService->getStyles()]);
    }


    /**
     * Загрузка изображения персонажа
     */
    public function uploadCharacterImage(Request $request, SeriesCharacter $character): JsonResponse
    {
        if ($character->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'image' => 'required|string', // base64
        ]);

        $imageData = base64_decode($validated['image']);
        $filename = 'characters/' . \Str::uuid() . '.jpg';
        
        \Storage::disk('public')->put($filename, $imageData);
        $url = \Storage::disk('public')->url($filename);

        // Добавляем к существующим изображениям
        $images = $character->reference_images ?? [];
        $images[] = $url;

        $character->update([
            'reference_images' => $images,
        ]);

        return response()->json([
            'character' => $character->fresh(),
            'image_url' => $url,
        ]);
    }


    /**
     * Удаление изображения персонажа
     */
    public function deleteCharacterImage(Request $request, SeriesCharacter $character): JsonResponse
    {
        if ($character->series->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Forbidden'], 403);
        }

        $validated = $request->validate([
            'image_index' => 'required|integer|min:0',
        ]);

        $images = $character->reference_images ?? [];
        
        if (isset($images[$validated['image_index']])) {
            // Удаляем файл
            $url = $images[$validated['image_index']];
            $path = str_replace('/storage/', '', parse_url($url, PHP_URL_PATH));
            \Storage::disk('public')->delete($path);
            
            // Удаляем из массива
            array_splice($images, $validated['image_index'], 1);
            
            $character->update([
                'reference_images' => $images,
            ]);
        }

        return response()->json([
            'character' => $character->fresh(),
        ]);
    }
}