<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;
use Illuminate\Database\Eloquent\Relations\HasMany;

class AiModel extends Model
{
    use HasFactory;

    protected $fillable = [
        'ai_provider_id',
        'name',
        'slug',
        'model_id',
        'category',
        'description',
        'input_price_per_1k',
        'output_price_per_1k',
        'price_per_generation',
        'markup_multiplier',
        'capabilities',
        'settings_schema',
        'default_settings',
        'max_tokens',
        'context_window',
        'max_tokens_param',
        'supports_streaming',
        'is_active',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'input_price_per_1k' => 'decimal:6',
            'output_price_per_1k' => 'decimal:6',
            'price_per_generation' => 'decimal:4',
            'markup_multiplier' => 'decimal:2',
            'capabilities' => 'array',
            'settings_schema' => 'array',
            'default_settings' => 'array',
            'supports_streaming' => 'boolean',
            'is_active' => 'boolean',
        ];
    }

    public function provider(): BelongsTo
    {
        return $this->belongsTo(AiProvider::class, 'ai_provider_id');
    }

    public function chats(): HasMany
    {
        return $this->hasMany(Chat::class);
    }

    public function generations(): HasMany
    {
        return $this->hasMany(Generation::class);
    }

    public function scopeActive($query)
    {
        return $query->where('is_active', true);
    }

    public function scopeByCategory($query, string $category)
    {
        return $query->where('category', $category);
    }

    /**
     * Calculate credits for text generation
     */
    public function calculateTextCredits(int $inputTokens, int $outputTokens): float
    {
        $inputCost = ($inputTokens / 1000) * $this->input_price_per_1k;
        $outputCost = ($outputTokens / 1000) * $this->output_price_per_1k;
        
        return round(($inputCost + $outputCost) * $this->markup_multiplier, 4);
    }

    /**
     * Расчёт кредитов для медиа-генерации.
     */
    public function calculateGenerationCredits(array $settings = []): float
    {
        $baseCost = $this->price_per_generation;
        $modifier = 1.0;

        // === ВИДЕО ===
        if ($this->category === 'video') {
            $duration = max(1, (int) ($settings['duration'] ?? 5));
            $pricingMode = $this->default_settings['pricing_mode'] ?? 'per_clip';

            if ($pricingMode === 'per_second') {
                $modifier *= $duration;
            } else {
                $modifier *= max(1, $duration / 5);
            }

            if (!empty($settings['resolution'])) {
                $res = strtolower($settings['resolution']);
                $modifier *= match (true) {
                    str_contains($res, '480') => 0.7,
                    str_contains($res, '720') => 1.0,
                    str_contains($res, '1080') => 1.5,
                    str_contains($res, '4k') => 2.5,
                    default => 1.0,
                };
            }

            if (!empty($settings['generate_audio'])) {
                $modifier *= 1.15;
            }
        }

        // === ИЗОБРАЖЕНИЯ ===
        if ($this->category === 'image') {
            // Пиксельное разрешение (для OpenAI/Nano Banana и др.)
            if (!empty($settings['resolution'])) {
                $modifier *= match ($settings['resolution']) {
                    '1024x1024' => 1.0,
                    '1536x1536', '1792x1024', '1024x1792' => 1.5,
                    '2048x2048' => 2.0,
                    default => 1.0,
                };
            }

            // "Логический" размер (для SeeDream / Seedream Lite)
            if (!empty($settings['size'])) {
                $modifier *= match ($settings['size']) {
                    '1K' => 0.8,
                    '2K' => 1.0,
                    '3K' => 1.3,
                    '4K' => 1.8,
                    default => 1.0,
                };
            }

            // Количество картинок (Seedream Lite может max 15)
            $maxImages = max(1, (int) ($settings['max_images'] ?? 1));
            $modifier *= $maxImages;
        }

        return round($baseCost * $modifier * $this->markup_multiplier, 4);
    }
}