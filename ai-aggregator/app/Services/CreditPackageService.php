<?php

namespace App\Services;

use App\Models\CreditPackage;
use App\Models\Payment;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class CreditPackageService
{
    public function __construct(
        private BalanceService $balanceService
    ) {}

    /**
     * Process credit package purchase
     */
    public function purchase(User $user, CreditPackage $package, Payment $payment): void
    {
        DB::transaction(function () use ($user, $package, $payment) {
            $totalCredits = $package->credits + $package->bonus_credits;

            $this->balanceService->addCredits(
                $user,
                $totalCredits,
                'credit_purchase',
                "Purchased {$package->name} ({$package->credits} + {$package->bonus_credits} bonus)",
                $payment,
                [
                    'package_id' => $package->id,
                    'package_name' => $package->name,
                    'credits' => $package->credits,
                    'bonus_credits' => $package->bonus_credits,
                ]
            );
        });
    }
}