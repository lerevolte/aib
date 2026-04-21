<?php

namespace App\Services;

use App\Models\Transaction;
use App\Models\User;
use App\Models\AiModel;
use Illuminate\Support\Facades\DB;

class BalanceService
{
    public function addCredits(
        User $user,
        float $amount,
        string $type,
        ?string $description = null,
        ?object $transactionable = null,
        ?array $metadata = null
    ): Transaction {
        return DB::transaction(function () use ($user, $amount, $type, $description, $transactionable, $metadata) {
            $user->lockForUpdate();
            $user->refresh();

            $balanceBefore = $user->credit_balance;
            $user->addCredits($amount);

            return Transaction::create([
                'user_id' => $user->id,
                'type' => $type,
                'amount' => $amount,
                'balance_before' => $balanceBefore,
                'balance_after' => $user->credit_balance,
                'balance_type' => 'credit',
                'description' => $description,
                'transactionable_type' => $transactionable ? get_class($transactionable) : null,
                'transactionable_id' => $transactionable?->id,
                'metadata' => $metadata,
            ]);
        });
    }

    public function deductCredits(
        User $user,
        float $amount,
        string $type,
        ?string $description = null,
        ?object $transactionable = null,
        ?array $metadata = null
    ): ?Transaction {
        return DB::transaction(function () use ($user, $amount, $type, $description, $transactionable, $metadata) {
            $user->lockForUpdate();
            $user->refresh();

            if (!$user->hasEnoughCredits($amount)) {
                return null;
            }

            $balanceBefore = $user->credit_balance;
            $user->deductCredits($amount);

            return Transaction::create([
                'user_id' => $user->id,
                'type' => $type,
                'amount' => -$amount,
                'balance_before' => $balanceBefore,
                'balance_after' => $user->credit_balance,
                'balance_type' => 'credit',
                'description' => $description,
                'transactionable_type' => $transactionable ? get_class($transactionable) : null,
                'transactionable_id' => $transactionable?->id,
                'metadata' => $metadata,
            ]);
        });
    }

    public function addPartnerBalance(
        User $user,
        float $amount,
        string $description,
        ?object $transactionable = null,
        ?array $metadata = null
    ): Transaction {
        return DB::transaction(function () use ($user, $amount, $description, $transactionable, $metadata) {
            $user->lockForUpdate();
            $user->refresh();

            $balanceBefore = $user->partner_balance;
            $user->addPartnerBalance($amount);

            return Transaction::create([
                'user_id' => $user->id,
                'type' => 'referral_bonus',
                'amount' => $amount,
                'balance_before' => $balanceBefore,
                'balance_after' => $user->partner_balance,
                'balance_type' => 'partner',
                'description' => $description,
                'transactionable_type' => $transactionable ? get_class($transactionable) : null,
                'transactionable_id' => $transactionable?->id,
                'metadata' => $metadata,
            ]);
        });
    }


    /**
     * Расчёт кредитов за текстовую генерацию
     */
    public function calculateTextCredits(AiModel $model, int $inputTokens, int $outputTokens): float
    {
        // Получаем цены из модели или используем дефолтные
        $inputPrice = $model->input_token_price ?? 0.000001;  // цена за 1 токен
        $outputPrice = $model->output_token_price ?? 0.000002;

        // Если цены указаны за 1000 токенов
        if ($inputPrice > 0.01) {
            $inputPrice = $inputPrice / 1000;
            $outputPrice = $outputPrice / 1000;
        }

        $cost = ($inputTokens * $inputPrice) + ($outputTokens * $outputPrice);
        
        // Минимальная стоимость
        return max($cost, 0.001);
    }
}