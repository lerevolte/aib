<?php

namespace App\Services;

use App\Models\Payment;
use App\Models\Plan;
use App\Models\Subscription;
use App\Models\User;
use Illuminate\Support\Facades\DB;

class SubscriptionService
{
    public function __construct(
        private BalanceService $balanceService
    ) {}

    /**
     * Create a new subscription for user
     */
    public function subscribe(User $user, Plan $plan, string $paymentProvider, ?string $providerSubscriptionId = null): Subscription
    {
        return DB::transaction(function () use ($user, $plan, $paymentProvider, $providerSubscriptionId) {
            // Cancel existing subscription if any
            $this->cancelExisting($user);

            // Calculate end date based on billing period
            $endsAt = $plan->billing_period === 'yearly' 
                ? now()->addYear() 
                : now()->addMonth();

            // Create subscription
            $subscription = Subscription::create([
                'user_id' => $user->id,
                'plan_id' => $plan->id,
                'status' => 'active',
                'payment_provider' => $paymentProvider,
                'payment_provider_subscription_id' => $providerSubscriptionId,
                'starts_at' => now(),
                'ends_at' => $endsAt,
            ]);

            // Add credits from plan
            if ($plan->credits > 0) {
                $this->balanceService->addCredits(
                    $user,
                    $plan->credits,
                    'subscription_payment',
                    "Subscription to {$plan->name} plan",
                    $subscription
                );
            }

            return $subscription;
        });
    }

    /**
     * Renew existing subscription
     */
    public function renew(Subscription $subscription): Subscription
    {
        return DB::transaction(function () use ($subscription) {
            $plan = $subscription->plan;
            
            $endsAt = $plan->billing_period === 'yearly'
                ? now()->addYear()
                : now()->addMonth();

            $subscription->update([
                'status' => 'active',
                'ends_at' => $endsAt,
            ]);

            // Add credits from plan
            if ($plan->credits > 0) {
                $this->balanceService->addCredits(
                    $subscription->user,
                    $plan->credits,
                    'subscription_payment',
                    "Renewal of {$plan->name} plan",
                    $subscription
                );
            }

            return $subscription;
        });
    }

    /**
     * Cancel subscription
     */
    public function cancel(Subscription $subscription): Subscription
    {
        $subscription->update([
            'status' => 'cancelled',
            'cancelled_at' => now(),
        ]);

        return $subscription;
    }

    /**
     * Cancel existing active subscription
     */
    private function cancelExisting(User $user): void
    {
        $existing = $user->activeSubscription()->first();
        
        if ($existing) {
            $this->cancel($existing);
        }
    }

    /**
     * Check and expire overdue subscriptions
     */
    public function expireOverdue(): int
    {
        return Subscription::where('status', 'active')
            ->where('ends_at', '<', now())
            ->update(['status' => 'expired']);
    }
}