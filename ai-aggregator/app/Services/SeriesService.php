<?php

namespace App\Services;

use App\Models\Series;
use App\Models\SeriesCharacter;
use App\Models\SeriesEpisode;
use App\Models\SeriesScene;
use App\Models\AiModel;
use App\Models\User;
use App\Services\AI\AiAdapterFactory;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class SeriesService
{
    /**
     * Максимум референсов на модель (как их принимает API).
     */
    protected const MODEL_REFERENCE_LIMITS = [
        // Видео-модели
        'seedance-2.0' => 9,
        'kling-3-pro-image2video' => 3,
        'kling-3-standard-image2video' => 3,

        // Image-модели
        'seedream-v5-lite' => 10,                         
        'seedream-v5-lite-image-to-image' => 10,
        'seedream-4.5' => 4,
        'nano-banana' => 3,
        'nano-banana-pro' => 3,
    ];


    public function __construct(
        protected GenerationService $generationService,
        protected BalanceService $balanceService,
        protected ImageStorageService $imageStorage,
        protected ElevenLabsService $elevenLabs,
        protected SyncLabsService $syncLabs,
        protected MusicService $musicService
    ) {}

    /**
     * Получить лимит референсов для конкретной модели.
     * Если модель в списке не указана — возвращает дефолт (3).
     */
    protected function getReferenceLimit(AiModel $model): int
    {
        return self::MODEL_REFERENCE_LIMITS[$model->model_id]
            ?? self::MODEL_REFERENCE_LIMITS[$model->slug]
            ?? 3;
    }

    /**
     * Проверить, поддерживает ли модель референсы персонажей.
     */
    protected function supportsReferenceImages(AiModel $model): bool
    {
        $caps = $model->capabilities ?? [];
        return in_array('reference_images', $caps, true);
    }

    /**
     * Собрать массив URL референсов для сцены с приоритетом:
     *   1. Явный референс (reference_image_url или изображение другой сцены) — первым.
     *   2. Фото всех персонажей сцены (все фото каждого, по кругу).
     *
     * Обрезает до лимита модели.
     */
    protected function collectSceneReferences(
        SeriesScene $scene,
        AiModel $model,
        ?string $explicitReferenceUrl = null
    ): array {
        $limit = $this->getReferenceLimit($model);
        $refs = [];

        // 1. Явный референс — наивысший приоритет
        if ($explicitReferenceUrl) {
            $refs[] = $explicitReferenceUrl;
        } elseif ($scene->reference_scene_id) {
            $refScene = SeriesScene::find($scene->reference_scene_id);
            if ($refScene && $refScene->scene_image_url) {
                $refs[] = $refScene->scene_image_url;
            }
        } elseif ($scene->reference_image_url) {
            $refs[] = $scene->reference_image_url;
        }

        // 2. Фото персонажей сцены — Character Lock
        $characters = $scene->characters()->get();
        foreach ($characters as $character) {
            $charImages = is_array($character->reference_images)
                ? $character->reference_images
                : (json_decode($character->reference_images ?? '[]', true) ?: []);

            foreach ($charImages as $img) {
                if (!empty($img) && !in_array($img, $refs, true)) {
                    $refs[] = $img;
                    if (count($refs) >= $limit) break 2; // прерываем оба цикла
                }
            }
        }

        $result = array_slice($refs, 0, $limit);

        \Log::info('Character Lock: scene references collected', [
            'scene_id' => $scene->id,
            'scene_number' => $scene->scene_number,
            'model' => $model->slug,
            'model_limit' => $limit,
            'total_collected' => count($result),
            'characters_in_scene' => $characters->pluck('name')->toArray(),
            'explicit_reference' => $explicitReferenceUrl ? 'yes' : 'no',
        ]);

        return $result;
    }

    /**
     * Генерация озвучки для сцены
     */
    public function generateVoiceOver(SeriesScene $scene, User $user): array
    {
        $dialogue = $scene->dialogue;
        
        if (empty($dialogue)) {
            throw new \RuntimeException('Сцена не содержит диалогов');
        }

        $series = $scene->episode->series;
        
        // Берём ВСЕХ персонажей сериала, не только прикреплённых к сцене
        $allCharacters = $series->characters;

        \Log::info('Voice generation - all characters', [
            'scene_id' => $scene->id,
            'characters' => $allCharacters->map(fn($c) => [
                'name' => $c->name,
                'voice_id' => $c->elevenlabs_voice_id,
            ])->toArray(),
        ]);

        $audioSegments = [];
        
        // Если у нас простой диалог без разметки
        if (!str_contains($dialogue, ':')) {
            $character = $allCharacters->whereNotNull('elevenlabs_voice_id')->first() ?? $allCharacters->first();
            $voiceId = $character?->elevenlabs_voice_id ?? 'EXAVITQu4vr4xnSDxMaL';
            
            \Log::info('Simple dialogue', ['voice_id' => $voiceId, 'character' => $character?->name]);
            
            $result = $this->elevenLabs->textToSpeech($dialogue, $voiceId);
            $audioSegments[] = $result;
        } else {
            // Парсим диалоги формата "Персонаж: реплика"
            $lines = explode("\n", $dialogue);
            
            foreach ($lines as $line) {
                $line = trim($line);
                if (empty($line)) continue;
                
                if (preg_match('/^([^:]+):\s*(.+)$/u', $line, $matches)) {
                    $characterName = trim($matches[1]);
                    $text = trim($matches[2]);
                    
                    // Ищем персонажа по имени среди ВСЕХ персонажей сериала
                    $character = $allCharacters->first(function($c) use ($characterName) {
                        $name = mb_strtolower(trim($c->name));
                        $search = mb_strtolower($characterName);
                        
                        // Точное совпадение
                        if ($name === $search) return true;
                        
                        // Имя начинается с поиска (Илья Петров -> Илья)
                        if (str_starts_with($name, $search . ' ')) return true;
                        
                        // Первое слово имени совпадает
                        $firstName = explode(' ', $name)[0];
                        if ($firstName === $search) return true;
                        
                        return false;
                    });
                    
                    $voiceId = $character?->elevenlabs_voice_id ?? 'EXAVITQu4vr4xnSDxMaL';
                    
                    \Log::info('Dialogue line', [
                        'character_name' => $characterName,
                        'found' => $character?->name,
                        'voice_id' => $voiceId,
                    ]);
                    
                    $voiceSettings = $character?->voice_settings ?? [];
                    
                    $result = $this->elevenLabs->textToSpeech($text, $voiceId, [
                        'stability' => $voiceSettings['stability'] ?? 0.5,
                        'similarity_boost' => $voiceSettings['similarity_boost'] ?? 0.75,
                    ]);
                    
                    $audioSegments[] = $result;
                }
            }
        }

        if (empty($audioSegments)) {
            throw new \RuntimeException('Не удалось сгенерировать аудио');
        }

        // Объединяем аудио сегменты если несколько
        if (count($audioSegments) > 1) {
            $finalAudioUrl = $this->mergeAudioSegments($audioSegments);
        } else {
            $finalAudioUrl = $audioSegments[0]['url'] ?? $audioSegments[0];
        }

        // Считаем стоимость
        $textLength = mb_strlen($dialogue);
        // ElevenLabs примерно $0.30 за 1000 символов, с наценкой 1.5x = ~40 руб за 1000 символов
        $credits = max(1, ceil($textLength / 100) * 0.5); // ~0.5 кредита за 100 символов

        $this->balanceService->deductCredits(
            $user,
            $credits,
            'credit_usage',
            "Voice generation: Scene {$scene->scene_number}"
        );

        $scene->update([
            'voice_audio_url' => $finalAudioUrl,
        ]);

        return [
            'url' => $finalAudioUrl,
            'segments' => count($audioSegments),
        ];
    }

    /**
     * Добавление фоновой музыки к сцене
     */
    public function addBackgroundMusic(SeriesScene $scene, string $musicStyle): array
    {
        $musicUrl = $this->musicService->getMusicByStyle($musicStyle);
        
        if (!$musicUrl) {
            throw new \RuntimeException("Music style '{$musicStyle}' not found");
        }

        $scene->update([
            'music_audio_url' => $musicUrl,
        ]);

        return ['url' => $musicUrl];
    }

    /**
     * Загрузка пользовательской музыки
     */
    public function uploadCustomMusic(SeriesScene $scene, string $base64Audio): array
    {
        $filename = 'music/scenes/' . Str::uuid() . '.mp3';
        Storage::disk('public')->put($filename, base64_decode($base64Audio));
        $url = Storage::disk('public')->url($filename);

        $scene->update([
            'music_audio_url' => $url,
        ]);

        return ['url' => $url];
    }

    /**
     * Генерация LipSync видео
     */
    public function generateLipSync(SeriesScene $scene, User $user): array
    {
        if (!$scene->scene_video_url) {
            throw new \RuntimeException('Сцена не содержит видео');
        }

        if (!$scene->voice_audio_url) {
            throw new \RuntimeException('Сцена не содержит озвучки');
        }

        // Получаем публичные URL
        $videoUrl = $this->getPublicUrl($scene->scene_video_url);
        $audioUrl = $this->getPublicUrl($scene->voice_audio_url);

        $result = $this->syncLabs->createLipSync($videoUrl, $audioUrl);

        // Списываем кредиты (примерно $0.50 за секунду)
        $credits = ($scene->duration_seconds ?? 5) * 0.50;
        $this->balanceService->deductCredits(
            $user,
            $credits,
            'credit_usage',
            "LipSync: Scene {$scene->scene_number}"
        );

        $scene->update([
            'lipsync_video_url' => $result['url'],
        ]);

        return $result;
    }

    /**
     * Сборка финального видео сцены (видео + голос + музыка)
     */
    public function buildFinalScene(SeriesScene $scene): string
    {
        $videoUrl = $scene->lipsync_video_url ?? $scene->scene_video_url;
        
        if (!$videoUrl) {
            throw new \RuntimeException('Нет видео для сборки');
        }

        $tempDir = storage_path('app/temp/scene_' . $scene->id);
        if (!file_exists($tempDir)) {
            mkdir($tempDir, 0755, true);
        }

        // Скачиваем видео
        $videoPath = $this->downloadFile($videoUrl, "{$tempDir}/video.mp4");
        
        // Скачиваем аудио если есть
        $voicePath = $scene->voice_audio_url 
            ? $this->downloadFile($scene->voice_audio_url, "{$tempDir}/voice.mp3")
            : null;
        
        $musicPath = $scene->music_audio_url
            ? $this->downloadFile($scene->music_audio_url, "{$tempDir}/music.mp3")
            : null;

        $outputFilename = 'videos/final_scenes/' . Str::uuid() . '.mp4';
        $outputPath = storage_path('app/public/' . $outputFilename);

        if (!file_exists(dirname($outputPath))) {
            mkdir(dirname($outputPath), 0755, true);
        }

        // Строим FFmpeg команду
        if ($voicePath && $musicPath) {
            // Видео + голос + музыка
            $command = "ffmpeg -y -i {$videoPath} -i {$voicePath} -i {$musicPath} " .
                "-filter_complex \"[1:a]volume=1.0[voice];[2:a]volume=0.3[music];[voice][music]amix=inputs=2:duration=first[aout]\" " .
                "-map 0:v -map \"[aout]\" -c:v copy -c:a aac -shortest {$outputPath} 2>&1";
        } elseif ($voicePath) {
            // Видео + голос
            $command = "ffmpeg -y -i {$videoPath} -i {$voicePath} " .
                "-map 0:v -map 1:a -c:v copy -c:a aac -shortest {$outputPath} 2>&1";
        } elseif ($musicPath) {
            // Видео + музыка
            $command = "ffmpeg -y -i {$videoPath} -i {$musicPath} " .
                "-map 0:v -map 1:a -c:v copy -c:a aac -shortest {$outputPath} 2>&1";
        } else {
            // Только видео — просто копируем
            copy($videoPath, $outputPath);
        }

        if (isset($command)) {
            exec($command, $output, $returnCode);
            
            if ($returnCode !== 0) {
                \Log::error('FFmpeg scene build failed', ['output' => $output]);
                throw new \RuntimeException('Failed to build final scene');
            }
        }

        // Очистка
        array_map('unlink', glob("{$tempDir}/*"));
        @rmdir($tempDir);

        $finalUrl = Storage::disk('public')->url($outputFilename);

        $scene->update([
            'final_scene_url' => $finalUrl,
        ]);

        return $finalUrl;
    }

    /**
     * Объединение аудио сегментов
     */
    protected function mergeAudioSegments(array $segments): string
    {
        $tempDir = storage_path('app/temp/audio_' . Str::random(8));
        mkdir($tempDir, 0755, true);

        $files = [];
        foreach ($segments as $i => $segment) {
            $localPath = "{$tempDir}/segment_{$i}.mp3";
            $this->downloadFile($segment['url'], $localPath);
            $files[] = $localPath;
        }

        // Создаём список файлов для FFmpeg
        $listFile = "{$tempDir}/list.txt";
        $listContent = '';
        foreach ($files as $file) {
            $listContent .= "file '{$file}'\n";
        }
        file_put_contents($listFile, $listContent);

        $outputFilename = 'audio/merged/' . Str::uuid() . '.mp3';
        $outputPath = storage_path('app/public/' . $outputFilename);

        if (!file_exists(dirname($outputPath))) {
            mkdir(dirname($outputPath), 0755, true);
        }

        $command = "ffmpeg -y -f concat -safe 0 -i {$listFile} -c copy {$outputPath} 2>&1";
        exec($command, $output, $returnCode);

        // Очистка
        array_map('unlink', glob("{$tempDir}/*"));
        @rmdir($tempDir);

        if ($returnCode !== 0) {
            throw new \RuntimeException('Failed to merge audio segments');
        }

        return Storage::disk('public')->url($outputFilename);
    }

    protected function downloadFile(string $url, string $path): string
    {
        if (str_contains($url, '/storage/')) {
            $relativePath = preg_replace('/.*\/storage\//', '', $url);
            if (Storage::disk('public')->exists($relativePath)) {
                $content = Storage::disk('public')->get($relativePath);
                file_put_contents($path, $content);
                return $path;
            }
        }

        $content = Http::timeout(120)->get($url)->body();
        file_put_contents($path, $content);
        return $path;
    }

    protected function getPublicUrl(string $url): string
    {
        if (str_starts_with($url, 'http')) {
            return $url;
        }
        
        return rtrim(config('app.url'), '/') . $url;
    }


    /**
     * Генерация сценария эпизода через AI
     */
    public function generateScript(SeriesEpisode $episode, AiModel $chatModel, User $user): array
    {
        $series = $episode->series;
        $characters = $series->characters;

        $prompt = $this->buildScriptPrompt($series, $episode, $characters);

        $messages = [
            ['role' => 'user', 'content' => $prompt]
        ];

        $adapter = AiAdapterFactory::make($chatModel->provider);
        
        $result = $adapter->chat($chatModel, $messages, [
            'system' => 'Ты профессиональный сценарист. Пиши сценарии в формате JSON. Отвечай только валидным JSON без дополнительного текста.',
            'max_tokens' => 4096,
        ]);

        // Списываем кредиты
        $inputTokens = $result['input_tokens'] ?? 0;
        $outputTokens = $result['output_tokens'] ?? 0;
        $credits = $chatModel->calculateTextCredits($inputTokens, $outputTokens);
        
        $this->balanceService->deductCredits(
            $user,
            $credits,
            'credit_usage',
            "Генерация сценария: {$episode->title}"
        );

        // Парсим JSON из ответа
        $script = $this->parseScriptResponse($result['content']);

        return $script;
    }

    /**
     * Создание сцен из сценария
     */
    public function createScenesFromScript(SeriesEpisode $episode, array $scriptData): void
    {
        // Удаляем старые сцены
        $episode->scenes()->delete();
        
        $sceneNumber = 1;

        foreach ($scriptData['scenes'] ?? [] as $sceneData) {
            $scene = SeriesScene::create([
                'episode_id' => $episode->id,
                'scene_number' => $sceneNumber++,
                'title' => $sceneData['title'] ?? null,
                'description' => $sceneData['description'] ?? '',
                'dialogue' => $sceneData['dialogue'] ?? null,
                'action' => $sceneData['action'] ?? null,
                'camera_direction' => $sceneData['camera_direction'] ?? null,
                'location' => $sceneData['location'] ?? null,
                'time_of_day' => $sceneData['time_of_day'] ?? 'day',
                'mood' => $sceneData['mood'] ?? null,
                'duration_seconds' => $sceneData['duration'] ?? 5,
                'status' => 'draft',
            ]);

            // Привязываем персонажей к сцене
            if (!empty($sceneData['characters'])) {
                foreach ($sceneData['characters'] as $charData) {
                    $character = $episode->series->characters()
                        ->where('name', $charData['name'])
                        ->first();

                    if ($character) {
                        $scene->characters()->attach($character->id, [
                            'action' => $charData['action'] ?? null,
                            'dialogue' => $charData['dialogue'] ?? null,
                        ]);
                    }
                }
            }
        }

        $episode->update([
            'script' => json_encode($scriptData),
            'status' => 'scripted',
        ]);
    }


    /**
     * Генерация промпта для изображения сцены
     */
    public function generateImagePrompt(SeriesScene $scene): string
    {
        $episode = $scene->episode;
        $series = $episode->series;
        $characters = $scene->characters;

        $parts = [];

        // Стиль сериала
        if ($series->style) {
            $parts[] = "Style: {$series->style}";
        }

        // Локация
        if ($scene->location) {
            $parts[] = "Setting: {$scene->location}";
        }
        if ($scene->time_of_day) {
            $parts[] = "Time: {$scene->time_of_day}";
        }
        if ($scene->mood) {
            $parts[] = "Mood: {$scene->mood}";
        }

        if ($characters->count() > 0) {
            $charDescriptions = [];
            foreach ($characters as $character) {
                if ($character->appearance) {
                    $charDescriptions[] = "{$character->name}: {$character->appearance}";
                }
            }
            if (!empty($charDescriptions)) {
                $parts[] = "Characters in scene: " . implode('. ', $charDescriptions);
            }
        }

        // Описание сцены
        $parts[] = "Scene: " . $scene->description;

        // Добавляем усилители стиля
        $styleBoost = $this->getStyleBoost($series->style);
        if ($styleBoost) {
            $parts[] = $styleBoost;
        }

        return implode('. ', $parts);
    }

    /**
     * Получить усилители стиля
     */
    protected function getStyleBoost(?string $style): string
    {
        if (!$style) return '';
        
        $style = strtolower($style);
        
        if (str_contains($style, 'anime') || str_contains($style, 'ghibli')) {
            return 'anime style, cel shading, vibrant colors, clean lines';
        }
        if (str_contains($style, 'pixar') || str_contains($style, '3d animation')) {
            return '3D rendered, Pixar quality, expressive characters, detailed textures';
        }
        if (str_contains($style, 'fantasy')) {
            return 'fantasy art, magical lighting, ethereal atmosphere, highly detailed';
        }
        if (str_contains($style, 'cyberpunk')) {
            return 'cyberpunk aesthetic, neon lights, rain, futuristic city, dark atmosphere';
        }
        if (str_contains($style, 'noir')) {
            return 'film noir, black and white, dramatic shadows, venetian blinds lighting';
        }
        if (str_contains($style, 'comic')) {
            return 'comic book art, bold outlines, halftone dots, dynamic composition';
        }
        if (str_contains($style, 'watercolor')) {
            return 'watercolor painting, soft washes, artistic brushstrokes, dreamy';
        }
        if (str_contains($style, 'oil painting')) {
            return 'oil painting style, textured brushstrokes, classical art, rich colors';
        }
        if (str_contains($style, 'concept art')) {
            return 'concept art, painterly, cinematic composition, detailed environment';
        }
        if (str_contains($style, 'cinematic') || str_contains($style, 'realistic')) {
            return 'cinematic lighting, film grain, photorealistic, high detail';
        }
        
        return '';
    }

    /**
     * Генерация промпта для видео сцены (описание + действие + движение камеры + речь персонажей)
     */
    public function generateVideoPrompt(SeriesScene $scene): string
    {
        $parts = [];

        // 1. Начальное визуальное состояние
        if ($scene->description) {
            $parts[] = $scene->description;
        }

        // 2. Действие/движение (главное для видео)
        if ($scene->action) {
            $parts[] = "Action: {$scene->action}";
        }

        // 3. Указания камеры
        if ($scene->camera_direction) {
            $parts[] = "Camera: {$scene->camera_direction}";
        }

        // 4. ДИАЛОГИ — ключевое изменение.
        // Если в сцене есть реплики, добавляем инструкции:
        //    - что персонажи ГОВОРЯТ,
        //    - что губы должны двигаться синхронно,
        //    - что мимика должна соответствовать тону реплики.
        if (!empty($scene->dialogue)) {
            $dialogueLines = $this->parseDialogueForVideo($scene->dialogue, $scene);

            if (!empty($dialogueLines)) {
                $parts[] = "Characters are speaking. Lips move naturally and synchronously with speech. Facial expressions match the emotion of the dialogue.";
                $parts[] = "Dialogue: " . implode(' | ', $dialogueLines);
            }
        }

        // 5. Настроение (помогает модели задать тон)
        if ($scene->mood) {
            $parts[] = "Mood: {$scene->mood}";
        }

        // 6. Качество и плавность
        $parts[] = "Smooth natural motion, realistic lip sync, expressive facial animation, high quality";

        return implode('. ', $parts);
    }

    /**
     * Парсит диалог формата "Персонаж: реплика" и готовит строки для видео-промпта.
     * Если персонаж найден в сериале — добавляет краткую внешность для консистентности.
     */
    protected function parseDialogueForVideo(string $dialogue, SeriesScene $scene): array
    {
        $characters = $scene->episode->series->characters;
        $lines = explode("\n", $dialogue);
        $result = [];

        foreach ($lines as $line) {
            $line = trim($line);
            if (empty($line)) {
                continue;
            }

            if (preg_match('/^([^:]+):\s*(.+)$/u', $line, $matches)) {
                $characterName = trim($matches[1]);
                $text = trim($matches[2]);

                // Ищем персонажа в сериале (чтобы добавить внешность, если есть)
                $character = $characters->first(function ($c) use ($characterName) {
                    $name = mb_strtolower(trim($c->name));
                    $search = mb_strtolower($characterName);
                    return $name === $search
                        || str_starts_with($name, $search . ' ')
                        || explode(' ', $name)[0] === $search;
                });

                if ($character && !empty($character->appearance)) {
                    // Короткая выжимка внешности — первые 80 символов, чтобы не раздувать промпт
                    $shortAppearance = mb_substr($character->appearance, 0, 80);
                    $result[] = "{$characterName} ({$shortAppearance}) says: \"{$text}\"";
                } else {
                    $result[] = "{$characterName} says: \"{$text}\"";
                }
            } else {
                // Диалог без разметки "имя:" — считаем закадровым/общим текстом
                $result[] = "Voice says: \"{$line}\"";
            }
        }

        return $result;
    }


    /**
     * Генерация изображения для сцены с Character Lock.
     */
    public function generateSceneImage(
        SeriesScene $scene,
        AiModel $imageModel,
        User $user,
        ?string $referenceImageUrl = null
    ): array {
        $episode = $scene->episode;
        $series = $episode->series;

        $prompt = $this->generateImagePrompt($scene);

        $adapter = AiAdapterFactory::make($imageModel->provider);

        $options = [
            'aspect_ratio' => $series->aspect_ratio ?? '16:9',
        ];

        // Сохраняем явный референс, если передан впервые
        if ($referenceImageUrl && $referenceImageUrl !== $scene->reference_image_url) {
            $scene->update(['reference_image_url' => $referenceImageUrl]);
        }

        // Character Lock: собираем все референсы сцены
        $references = $this->collectSceneReferences($scene, $imageModel, $referenceImageUrl);

        if (!empty($references)) {
            $options['reference_images'] = $references;
        }

        $result = $adapter->generateImage($imageModel, $prompt, $options);
        $imageUrl = $this->imageStorage->saveFromResult($result, 'series/scenes');

        $scene->update([
            'scene_image_url' => $imageUrl,
            'image_prompt' => $prompt,
        ]);

        $credits = $imageModel->calculateGenerationCredits($options);

        $this->balanceService->deductCredits(
            $user,
            $credits,
            'credit_usage',
            "Scene image: Episode {$episode->episode_number}, Scene {$scene->scene_number}"
        );

        return [
            'url' => $imageUrl,
            'prompt' => $prompt,
        ];
    }

    /**
     * Загрузка изображения для сцены
     */
    public function uploadSceneImage(SeriesScene $scene, string $imageBase64): string
    {
        $url = $this->imageStorage->saveFromBase64($imageBase64, 'series/scenes', 'jpg');
        
        $scene->update([
            'scene_image_url' => $url,
            'status' => 'image_ready',
        ]);

        return $url;
    }

    /**
     * Генерация видео для сцены с Character Lock (для моделей, поддерживающих reference_images).
     */
    public function generateSceneVideo(SeriesScene $scene, AiModel $videoModel, User $user): array
    {
        $prompt = $scene->video_prompt ?: $this->generateVideoPrompt($scene);
        $series = $scene->episode->series;

        $settings = [
            'aspect_ratio' => $series->aspect_ratio ?? '16:9',
            'duration' => $scene->duration_seconds > 5 ? 10 : 5,
        ];

        // Изображение сцены как первый кадр (image-to-video)
        if ($scene->scene_image_url) {
            $settings['image_url'] = $scene->scene_image_url;
        }

        // Character Lock для видео: только если модель поддерживает reference_images
        // (Kling 3, Seedance). На Kling 2.6 и Wan 2.7 этот блок проигнорируется.
        if ($this->supportsReferenceImages($videoModel)) {
            $references = $this->collectSceneReferences($scene, $videoModel);
            if (!empty($references)) {
                $settings['reference_images'] = $references;
            }
        }

        $result = $this->generationService->generateVideo($videoModel, $prompt, $settings);

        $credits = $videoModel->calculateGenerationCredits($settings);

        $this->balanceService->deductCredits(
            $user,
            $credits,
            'credit_usage',
            "Scene video: {$scene->episode->series->title} - Scene {$scene->scene_number}"
        );

        $scene->update([
            'video_prompt' => $prompt,
            'scene_video_url' => $result['url'],
            'status' => 'video_ready',
            'credits_used' => $scene->credits_used + $credits,
        ]);

        return $result;
    }

 
    /**
     * Генерация изображения персонажа
     */
    public function generateCharacterImage(SeriesCharacter $character, AiModel $imageModel, User $user): array
    {
        $series = $character->series;
        
        // Формируем промпт с учётом стиля сериала
        $stylePrompt = $series->style ? "Style: {$series->style}. " : "";
        
        $prompt = "{$stylePrompt}Character portrait: {$character->name}. {$character->appearance}";
        
        if ($character->personality) {
            $prompt .= " Personality shown through expression: {$character->personality}.";
        }

        // Добавляем технические параметры для стиля
        if (str_contains(strtolower($series->style), 'anime')) {
            $prompt .= " anime style, vibrant colors, clean lines, expressive eyes";
        } elseif (str_contains(strtolower($series->style), 'fantasy')) {
            $prompt .= " fantasy art style, magical atmosphere, detailed, epic";
        } elseif (str_contains(strtolower($series->style), 'pixar') || str_contains(strtolower($series->style), '3d animation')) {
            $prompt .= " 3D rendered, Pixar style, expressive, high quality";
        } elseif (str_contains(strtolower($series->style), 'comic')) {
            $prompt .= " comic book style, bold outlines, dynamic";
        } elseif (str_contains(strtolower($series->style), 'noir')) {
            $prompt .= " film noir style, black and white, dramatic shadows, high contrast";
        } elseif (str_contains(strtolower($series->style), 'cyberpunk')) {
            $prompt .= " cyberpunk style, neon lights, futuristic, dark atmosphere";
        } elseif (str_contains(strtolower($series->style), 'watercolor')) {
            $prompt .= " watercolor painting style, soft edges, artistic";
        }

        \Log::info('Generating character image', [
            'character' => $character->name,
            'style' => $series->style,
            'prompt' => $prompt,
        ]);

        $adapter = AiAdapterFactory::make($imageModel->provider);
        
        $options = [
            'aspect_ratio' => '1:1', // Портрет
        ];

        $result = $adapter->generateImage($imageModel, $prompt, $options);

        // Сохраняем изображение
        $imageUrl = $this->imageStorage->saveFromResult($result, 'characters');

        // Добавляем к существующим изображениям
        $images = $character->reference_images ?? [];
        $images[] = $imageUrl;

        $character->update([
            'reference_images' => $images,
        ]);

        // Списываем кредиты
        $credits = $imageModel->calculateGenerationCredits([]);
        $this->balanceService->deductCredits(
            $user,
            $credits,
            'credit_usage',
            "Character image: {$character->name}"
        );

        return [
            'url' => $imageUrl,
            'character' => $character->fresh(),
        ];
    }

    /**
     * Склеивание видео сцен в финальное видео эпизода
     */
    public function mergeEpisodeVideos(SeriesEpisode $episode): string
    {
        $scenes = $episode->scenes()
            ->whereNotNull('scene_video_url')
            ->orderBy('scene_number')
            ->get();

        if ($scenes->isEmpty()) {
            throw new \Exception('No scenes with videos to merge');
        }

        // Используем FFmpeg для склеивания
        $videoFiles = $scenes->pluck('scene_video_url')->toArray();
        $outputPath = $this->mergeVideosWithFFmpeg($videoFiles, $episode->id);

        $episode->update([
            'final_video_url' => $outputPath,
            'status' => 'completed',
            'duration_seconds' => $scenes->sum('duration_seconds'),
            'total_credits_used' => $scenes->sum('credits_used'),
        ]);

        return $outputPath;
    }

    protected function mergeVideosWithFFmpeg(array $videoUrls, int $episodeId): string
    {
        $tempDir = storage_path('app/temp/merge_' . $episodeId);
        if (!file_exists($tempDir)) {
            mkdir($tempDir, 0755, true);
        }

        // Скачиваем все видео
        $localFiles = [];
        foreach ($videoUrls as $index => $url) {
            // Если URL локальный
            if (str_contains($url, '/storage/')) {
                $relativePath = preg_replace('/.*\/storage\//', '', $url);
                $sourcePath = storage_path('app/public/' . $relativePath);
                if (file_exists($sourcePath)) {
                    $localFiles[] = $sourcePath;
                    continue;
                }
            }
            
            // Скачиваем удалённый файл
            $localPath = "{$tempDir}/video_{$index}.mp4";
            $content = Http::timeout(120)->get($url)->body();
            file_put_contents($localPath, $content);
            $localFiles[] = $localPath;
        }

        if (empty($localFiles)) {
            throw new \Exception('No video files to merge');
        }

        // Создаём файл списка для FFmpeg
        $listFile = "{$tempDir}/list.txt";
        $listContent = '';
        foreach ($localFiles as $file) {
            $listContent .= "file '{$file}'\n";
        }
        file_put_contents($listFile, $listContent);

        // Выходной файл
        $outputFilename = 'episodes/' . Str::uuid() . '.mp4';
        $outputDir = storage_path('app/public/episodes');
        if (!file_exists($outputDir)) {
            mkdir($outputDir, 0755, true);
        }
        $outputPath = storage_path('app/public/' . $outputFilename);

        // Запускаем FFmpeg
        $command = "ffmpeg -y -f concat -safe 0 -i {$listFile} -c copy {$outputPath} 2>&1";
        exec($command, $output, $returnCode);

        if ($returnCode !== 0) {
            // Если copy не работает, пробуем перекодировать
            $command = "ffmpeg -y -f concat -safe 0 -i {$listFile} -c:v libx264 -c:a aac -strict experimental {$outputPath} 2>&1";
            exec($command, $output, $returnCode);
        }

        // Очищаем временные файлы
        array_map('unlink', glob("{$tempDir}/*"));
        @rmdir($tempDir);

        if ($returnCode !== 0 || !file_exists($outputPath)) {
            throw new \Exception('FFmpeg merge failed: ' . implode("\n", $output));
        }

        return Storage::disk('public')->url($outputFilename);
    }

    protected function buildScriptPrompt(Series $series, SeriesEpisode $episode, $characters): string
    {
        $charList = $characters->map(fn($c) => "- {$c->name}: {$c->description}. Внешность: {$c->appearance}")->join("\n");

        return <<<PROMPT
Напиши сценарий для эпизода {$episode->episode_number} сериала "{$series->title}".

Жанр: {$series->genre}
Визуальный стиль: {$series->style}
Описание сериала: {$series->description}

Название эпизода: {$episode->title}
Синопсис: {$episode->synopsis}

Персонажи:
{$charList}

ВАЖНО: Верни ТОЛЬКО валидный JSON без markdown-разметки, без ```json``` тегов, просто чистый JSON:
{
  "scenes": [
    {
      "title": "Название сцены",
      "description": "Детальное визуальное описание сцены для генерации изображения. Опиши что видно в кадре, композицию, освещение, детали окружения.",
      "location": "Место действия",
      "time_of_day": "day",
      "mood": "Настроение сцены",
      "action": "Описание движения и действий для генерации видео. Как двигается камера, что происходит.",
      "camera_direction": "Указания для камеры: крупный план, общий план, движение камеры",
      "duration": 5,
      "characters": [
        {
          "name": "Имя персонажа из списка выше",
          "action": "Что делает персонаж",
          "dialogue": "Реплика персонажа если есть"
        }
      ],
      "dialogue": "Полный диалог сцены если есть"
    }
  ]
}

Создай 5-8 сцен. Каждая сцена должна быть 5-10 секунд. Общая длительность эпизода 30-60 секунд.
Описания должны быть достаточно детальными для генерации качественных изображений в стиле {$series->style}.
PROMPT;
    }

    protected function parseScriptResponse(string $response): array
    {
        // Убираем markdown-разметку если есть
        $response = preg_replace('/```json\s*/', '', $response);
        $response = preg_replace('/```\s*/', '', $response);
        $response = trim($response);
        
        // Ищем JSON в ответе
        if (preg_match('/\{[\s\S]*\}/m', $response, $matches)) {
            $json = json_decode($matches[0], true);
            if ($json && isset($json['scenes'])) {
                return $json;
            }
        }

        // Пробуем распарсить весь ответ как JSON
        $json = json_decode($response, true);
        if ($json && isset($json['scenes'])) {
            return $json;
        }

        throw new \Exception('Failed to parse script response. Response: ' . substr($response, 0, 500));
    }

    /**
     * Генерация концепта сериала на основе идеи
     */
    public function generateConcept(Series $series, AiModel $chatModel, User $user): array
    {
        $adapter = AiAdapterFactory::make($chatModel->provider);

        $prompt = <<<PROMPT
    Ты - профессиональный сценарист. На основе идеи пользователя создай детальный концепт сериала.

    ИДЕЯ ПОЛЬЗОВАТЕЛЯ:
    {$series->idea}

    ПАРАМЕТРЫ:
    - Количество эпизодов: {$series->planned_episodes}
    - Сцен на эпизод: {$series->scenes_per_episode}
    - Визуальный стиль: {$series->style}

    Верни JSON в следующем формате (без markdown, только чистый JSON):
    {
        "title": "Название сериала",
        "genre": "Жанр",
        "style": "{$series->style}",
        "description": "Краткое описание сериала (2-3 предложения)",
        "target_audience": "Целевая аудитория",
        "tone": "Тональность",
        "setting": "Место и время действия",
        "main_conflict": "Главный конфликт сериала",
        "characters": [
            {
                "name": "Имя персонажа",
                "role": "главный герой / антагонист / второстепенный",
                "description": "Кто этот персонаж, его история",
                "appearance": "ДЕТАЛЬНОЕ описание внешности для генерации изображений: пол, возраст (точный), телосложение, рост, цвет и длина волос, цвет глаз, форма лица, особые черты, типичная одежда. Стиль: {$series->style}",
                "personality": "Характер и мотивация"
            }
        ],
        "episodes": [
            {
                "episode_number": 1,
                "title": "Название эпизода",
                "synopsis": "Краткое содержание эпизода",
                "key_scenes": [
                    {
                        "characters_in_scene": ["Имя персонажа 1", "Имя персонажа 2"],
                        "description": "ВИЗУАЛЬНОЕ описание кадра: что ВИДНО на изображении. ОБЯЗАТЕЛЬНО включи описание внешности каждого персонажа из characters_in_scene. Пример: 'Высокий мужчина лет 30 с короткими чёрными волосами в чёрном плаще стоит рядом с молодой женщиной с рыжими волосами в зелёном платье. Они находятся в тёмном готическом зале с витражными окнами.'",
                        "action": "Что происходит, движение, действия персонажей",
                        "dialogue": "Диалоги в формате 'Имя: Реплика'",
                        "location": "Локация",
                        "mood": "Настроение"
                    }
                ]
            }
        ]
    }

    КРИТИЧЕСКИ ВАЖНЫЕ ПРАВИЛА:
    1. В поле "description" каждой сцены ОБЯЗАТЕЛЬНО опиши внешность КАЖДОГО персонажа из "characters_in_scene"
    2. Описание сцены должно быть визуальным - что конкретно видно в кадре, как выглядят люди
    3. НЕ пиши абстрактно "Лиорен входит" - пиши "Высокий мужчина 25 лет с серебристыми волосами до плеч в чёрном плаще входит"
    4. Создай РОВНО {$series->scenes_per_episode} сцен для КАЖДОГО эпизода
    5. Создай РОВНО {$series->planned_episodes} эпизодов
    6. Верни ТОЛЬКО JSON, без комментариев
    PROMPT;

        $messages = [
            ['role' => 'user', 'content' => $prompt]
        ];

        $response = $adapter->chat($chatModel, $messages, [
            'temperature' => 0.8,
            'max_tokens' => 10000,
        ]);

        $content = $response['content'] ?? '';
        
        $content = preg_replace('/```json\s*/', '', $content);
        $content = preg_replace('/```\s*$/', '', $content);
        $content = trim($content);

        $conceptData = json_decode($content, true);

        if (!$conceptData) {
            throw new \RuntimeException('Не удалось распарсить ответ AI: ' . substr($content, 0, 500));
        }

        $conceptData['style'] = $series->style;

        // Списываем кредиты
        $inputTokens = $response['usage']['prompt_tokens'] ?? 0;
        $outputTokens = $response['usage']['completion_tokens'] ?? 0;
        $credits = $this->balanceService->calculateTextCredits($chatModel, $inputTokens, $outputTokens);
        
        $this->balanceService->deductCredits(
            $user,
            $credits,
            'credit_usage',
            "Series concept generation: {$series->title}"
        );

        return $conceptData;
    }

    /**
     * Применение концепта к сериалу
     */
    public function applyConcept(Series $series, array $conceptData): Series
    {
         // Удаляем старые данные при перегенерации
        $series->characters()->delete();
        $series->episodes()->delete();
        // Обновляем данные сериала
        $series->update([
            'title' => $conceptData['title'] ?? $series->title,
            'genre' => $conceptData['genre'] ?? $series->genre,
            'style' => $conceptData['style'] ?? $series->style,
            'description' => $conceptData['description'] ?? $series->description,
            'concept' => json_encode($conceptData),
            'status' => 'concept',
        ]);

        // Создаём персонажей и сохраняем маппинг имя -> id
        $characterMap = [];
        if (!empty($conceptData['characters'])) {
            foreach ($conceptData['characters'] as $idx => $charData) {
                $character = $series->characters()->create([
                    'name' => $charData['name'],
                    'description' => $charData['description'] ?? '',
                    'appearance' => $charData['appearance'] ?? '',
                    'personality' => $charData['personality'] ?? '',
                    'sort_order' => $idx + 1,
                ]);
                $characterMap[mb_strtolower($charData['name'])] = $character->id;
            }
        }

        // Создаём эпизоды и сцены
        if (!empty($conceptData['episodes'])) {
            foreach ($conceptData['episodes'] as $epData) {
                $episode = $series->episodes()->create([
                    'episode_number' => $epData['episode_number'],
                    'title' => $epData['title'],
                    'synopsis' => $epData['synopsis'] ?? '',
                    'status' => 'draft',
                ]);

                if (!empty($epData['key_scenes'])) {
                    foreach ($epData['key_scenes'] as $sceneIdx => $sceneData) {
                        $scene = $episode->scenes()->create([
                            'scene_number' => $sceneIdx + 1,
                            'description' => $sceneData['description'] ?? '',
                            'action' => $sceneData['action'] ?? '',
                            'dialogue' => $sceneData['dialogue'] ?? '',
                            'location' => $sceneData['location'] ?? '',
                            'mood' => $sceneData['mood'] ?? '',
                            'duration_seconds' => 5,
                            'status' => 'draft',
                        ]);

                        // Привязываем персонажей к сцене
                        $characterIds = [];
                        $charactersInScene = $sceneData['characters_in_scene'] ?? [];
                        
                        // Также ищем персонажей в диалогах
                        if (!empty($sceneData['dialogue'])) {
                            foreach ($characterMap as $name => $id) {
                                if (stripos($sceneData['dialogue'], $name) !== false) {
                                    $characterIds[$id] = true;
                                }
                            }
                        }
                        
                        // Добавляем явно указанных персонажей
                        foreach ($charactersInScene as $charName) {
                            $normalizedName = mb_strtolower(trim($charName));
                            if (isset($characterMap[$normalizedName])) {
                                $characterIds[$characterMap[$normalizedName]] = true;
                            }
                        }

                        if (!empty($characterIds)) {
                            $scene->characters()->sync(array_keys($characterIds));
                        }
                    }
                }
            }
        }

        return $series->fresh(['characters', 'episodes.scenes.characters']);
    }

    /**
     * Регенерация только эпизодов (без персонажей)
     */
    public function regenerateEpisodes(Series $series, AiModel $chatModel, User $user): array
    {
        // Удаляем старые эпизоды
        $series->episodes()->delete();

        $characters = $series->characters->map(function ($char) {
            return "- {$char->name}: {$char->description}";
        })->join("\n");

        $prompt = <<<PROMPT
    Ты - профессиональный сценарист. Создай сценарий для сериала.

    СЕРИАЛ: {$series->title}
    ОПИСАНИЕ: {$series->description}
    ЖАНР: {$series->genre}
    СТИЛЬ: {$series->style}
    КОЛИЧЕСТВО ЭПИЗОДОВ: {$series->planned_episodes}

    ПЕРСОНАЖИ:
    {$characters}

    Верни JSON (без markdown):
    {
        "episodes": [
            {
                "episode_number": 1,
                "title": "Название",
                "synopsis": "Содержание",
                "key_scenes": [
                    {
                        "description": "Что видно в кадре",
                        "action": "Что происходит",
                        "dialogue": "Персонаж: Реплика",
                        "location": "Локация",
                        "mood": "Настроение"
                    }
                ]
            }
        ]
    }

    Создай 3-5 сцен для каждого эпизода. Используй существующих персонажей.
    PROMPT;

        $adapter = AiAdapterFactory::make($chatModel->provider);
        $response = $adapter->chat($chatModel, [['role' => 'user', 'content' => $prompt]], [
            'temperature' => 0.8,
            'max_tokens' => 6000,
        ]);

        $content = $response['content'] ?? '';
        $content = preg_replace('/```json\s*/', '', $content);
        $content = preg_replace('/```\s*$/', '', $content);

        $data = json_decode(trim($content), true);

        if (!$data || empty($data['episodes'])) {
            throw new \RuntimeException('Не удалось сгенерировать эпизоды');
        }

        // Создаём эпизоды
        foreach ($data['episodes'] as $epData) {
            $episode = $series->episodes()->create([
                'episode_number' => $epData['episode_number'],
                'title' => $epData['title'],
                'synopsis' => $epData['synopsis'] ?? '',
                'status' => 'draft',
            ]);

            if (!empty($epData['key_scenes'])) {
                foreach ($epData['key_scenes'] as $sceneIdx => $sceneData) {
                    $episode->scenes()->create([
                        'scene_number' => $sceneIdx + 1,
                        'description' => $sceneData['description'] ?? '',
                        'action' => $sceneData['action'] ?? '',
                        'dialogue' => $sceneData['dialogue'] ?? '',
                        'location' => $sceneData['location'] ?? '',
                        'mood' => $sceneData['mood'] ?? '',
                        'duration_seconds' => 5,
                        'status' => 'draft',
                    ]);
                }
            }
        }

        // Списываем кредиты
        $inputTokens = $response['usage']['prompt_tokens'] ?? 0;
        $outputTokens = $response['usage']['completion_tokens'] ?? 0;
        $credits = $this->balanceService->calculateTextCredits($chatModel, $inputTokens, $outputTokens);
        
        $this->balanceService->deductCredits($user, $credits, 'credit_usage', "Episodes regeneration");

        return $data;
    }
}