<?php

namespace App\Services;

use App\Models\Payment;
use App\Models\ReferralEarning;
use App\Models\User;
use App\Models\WithdrawalRequest;
use Illuminate\Support\Facades\DB;

class ReferralService
{
    // Проценты по уровням
    private const LEVEL_PERCENTAGES = [
        1 => 15.0,
        2 => 10.0,
        3 => 5.0,
    ];

    // Минимальная сумма для вывода
    private const MIN_WITHDRAWAL = 10.0;

    public function __construct(
        private BalanceService $balanceService
    ) {}

    /**
     * Начисление реферальных бонусов после успешного платежа
     */
    public function processPayment(Payment $payment): void
    {
        $user = $payment->user;
        $amount = $payment->amount;
        $currency = $payment->currency;

        // Проходим по 3 уровням рефералов
        $currentUser = $user;
        
        for ($level = 1; $level <= 3; $level++) {
            $referrer = $currentUser->referrer;
            
            if (!$referrer) {
                break;
            }

            $percentage = self::LEVEL_PERCENTAGES[$level];
            $earnedAmount = round($amount * ($percentage / 100), 2);

            // Создаём запись о начислении
            $earning = ReferralEarning::create([
                'user_id' => $referrer->id,
                'from_user_id' => $user->id,
                'payment_id' => $payment->id,
                'level' => $level,
                'payment_amount' => $amount,
                'percentage' => $percentage,
                'earned_amount' => $earnedAmount,
                'currency' => $currency,
            ]);

            // Начисляем на партнёрский баланс
            $this->balanceService->addPartnerBalance(
                $referrer,
                $earnedAmount,
                "Referral bonus L{$level} from payment #{$payment->id}",
                $earning,
                [
                    'from_user_id' => $user->id,
                    'payment_id' => $payment->id,
                    'level' => $level,
                    'percentage' => $percentage,
                ]
            );

            // Переходим к следующему уровню
            $currentUser = $referrer;
        }
    }

    /**
     * Получение статистики реферальной программы
     */
    public function getStats(User $user): array
    {
        // Обновляем данные пользователя
        $user->refresh();

        // Прямые рефералы (уровень 1)
        $directReferrals = User::where('referrer_id', $user->id)->count();

        // Рефералы 2 уровня
        $level2Referrals = User::whereIn('referrer_id', function ($query) use ($user) {
            $query->select('id')->from('users')->where('referrer_id', $user->id);
        })->count();

        // Рефералы 3 уровня
        $level3Referrals = User::whereIn('referrer_id', function ($query) use ($user) {
            $query->select('id')->from('users')->whereIn('referrer_id', function ($q) use ($user) {
                $q->select('id')->from('users')->where('referrer_id', $user->id);
            });
        })->count();

        // Общие начисления
        $totalEarnings = ReferralEarning::where('user_id', $user->id)->sum('earned_amount');

        // Начисления по уровням
        $earningsByLevel = ReferralEarning::where('user_id', $user->id)
            ->selectRaw('level, SUM(earned_amount) as total')
            ->groupBy('level')
            ->pluck('total', 'level')
            ->toArray();

        // Общий оборот структуры (сумма платежей от рефералов)
        $totalVolume = ReferralEarning::where('user_id', $user->id)->sum('payment_amount');

        // Количество транзакций
        $totalTransactions = ReferralEarning::where('user_id', $user->id)->count();

        return [
            'partner_balance' => $user->partner_balance,
            'total_earnings' => $totalEarnings,
            'earnings_by_level' => [
                1 => $earningsByLevel[1] ?? 0,
                2 => $earningsByLevel[2] ?? 0,
                3 => $earningsByLevel[3] ?? 0,
            ],
            'referrals_count' => [
                'level_1' => $directReferrals,
                'level_2' => $level2Referrals,
                'level_3' => $level3Referrals,
                'total' => $directReferrals + $level2Referrals + $level3Referrals,
            ],
            'total_volume' => $totalVolume,
            'total_transactions' => $totalTransactions,
            'referral_link' => url("/register?ref={$user->referral_code}"),
            'referral_code' => $user->referral_code,
        ];
    }

    /**
     * Список рефералов пользователя
     */
    public function getReferrals(User $user, int $level = 1, int $perPage = 20)
    {
        $query = match ($level) {
            1 => User::where('referrer_id', $user->id),
            2 => User::whereIn('referrer_id', function ($q) use ($user) {
                $q->select('id')->from('users')->where('referrer_id', $user->id);
            }),
            3 => User::whereIn('referrer_id', function ($q) use ($user) {
                $q->select('id')->from('users')->whereIn('referrer_id', function ($q2) use ($user) {
                    $q2->select('id')->from('users')->where('referrer_id', $user->id);
                });
            }),
            default => User::where('referrer_id', $user->id),
        };

        return $query->select([
            'id',
            'name',
            'email',
            'created_at',
        ])->orderByDesc('created_at')->paginate($perPage);
    }

    /**
     * История начислений
     */
    public function getEarningsHistory(User $user, int $perPage = 20)
    {
        return ReferralEarning::where('user_id', $user->id)
            ->with(['fromUser:id,name,email', 'payment:id,amount,currency,type'])
            ->orderByDesc('created_at')
            ->paginate($perPage);
    }

    /**
     * Создание заявки на вывод
     */
    public function createWithdrawal(
        User $user,
        float $amount,
        string $method,
        array $paymentDetails = []
    ): WithdrawalRequest {
        if ($amount < self::MIN_WITHDRAWAL) {
            throw new \RuntimeException("Minimum withdrawal amount is " . self::MIN_WITHDRAWAL);
        }

        if ($user->partner_balance < $amount) {
            throw new \RuntimeException('Insufficient partner balance');
        }

        return DB::transaction(function () use ($user, $amount, $method, $paymentDetails) {
            // Списываем с партнёрского баланса
            $user->decrement('partner_balance', $amount);

            // Создаём заявку
            return WithdrawalRequest::create([
                'user_id' => $user->id,
                'amount' => $amount,
                'currency' => 'USD',
                'method' => $method,
                'payment_details' => $paymentDetails,
                'status' => 'pending',
            ]);
        });
    }

    /**
     * Перевод с партнёрского на основной баланс
     */
    public function transferToMainBalance(User $user, float $amount): void
    {
        if ($amount <= 0) {
            throw new \RuntimeException('Amount must be positive');
        }

        if ($user->partner_balance < $amount) {
            throw new \RuntimeException('Insufficient partner balance');
        }

        DB::transaction(function () use ($user, $amount) {
            $user->decrement('partner_balance', $amount);
            
            $this->balanceService->addCredits(
                $user,
                $amount,
                'referral_bonus',
                'Transfer from partner balance',
                null,
                ['source' => 'partner_balance_transfer']
            );
        });
    }

    /**
     * Маскирование email для отображения
     */
    public function maskEmail(string $email): string
    {
        $parts = explode('@', $email);
        if (count($parts) !== 2) {
            return '***@***';
        }

        $name = $parts[0];
        $domain = $parts[1];

        $maskedName = substr($name, 0, 2) . str_repeat('*', max(0, strlen($name) - 2));
        
        return $maskedName . '@' . $domain;
    }
}