<?php

namespace App\Models;

use Illuminate\Database\Eloquent\Factories\HasFactory;
use Illuminate\Database\Eloquent\Model;

class CreditPackage extends Model
{
    use HasFactory;

    protected $fillable = [
        'name',
        'price',
        'currency',
        'credits',
        'bonus_credits',
        'is_active',
        'sort_order',
    ];

    protected function casts(): array
    {
        return [
            'price' => 'decimal:2',
            'credits' => 'decimal:2',
            'bonus_credits' => 'decimal:2',
            'is_active' => 'boolean',
        ];
    }

    public function getTotalCreditsAttribute(): float
    {
        return $this->credits + $this->bonus_credits;
    }

    public function scopeActive($query)
    {
        return $query->where('is_active', true);
    }
}