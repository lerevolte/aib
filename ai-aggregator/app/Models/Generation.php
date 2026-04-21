<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;
use Illuminate\Database\Eloquent\Relations\BelongsTo;

class Generation extends Model
{
    use HasFactory;

    protected $fillable = [
        'user_id',
        'ai_model_id',
        'type',
        'status',
        'prompt',
        'negative_prompt',
        'settings',
        'result_url',
        'thumbnail_url',
        'credits_used',
        'error_message',
        'provider_job_id',
        'is_favorite',
        'completed_at',
    ];

    protected function casts(): array
    {
        return [
            'settings' => 'array',
            'credits_used' => 'decimal:4',
            'is_favorite' => 'boolean',
            'completed_at' => 'datetime',
        ];
    }

    public function user(): BelongsTo
    {
        return $this->belongsTo(User::class);
    }

    public function aiModel(): BelongsTo
    {
        return $this->belongsTo(AiModel::class);
    }

    public function isPending(): bool
    {
        return $this->status === 'pending';
    }

    public function isProcessing(): bool
    {
        return $this->status === 'processing';
    }

    public function isCompleted(): bool
    {
        return $this->status === 'completed';
    }

    public function isFailed(): bool
    {
        return $this->status === 'failed';
    }

    public function markAsProcessing(): void
    {
        $this->update(['status' => 'processing']);
    }

    public function markAsCompleted(string $resultUrl, ?string $thumbnailUrl = null): void
    {
        $this->update([
            'status' => 'completed',
            'result_url' => $resultUrl,
            'thumbnail_url' => $thumbnailUrl,
            'completed_at' => now(),
        ]);
    }

    public function markAsFailed(string $errorMessage): void
    {
        $this->update([
            'status' => 'failed',
            'error_message' => $errorMessage,
        ]);
    }
}