<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CreditPackage;
use App\Models\Plan;
use App\Models\Subscription;
use App\Services\BalanceService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class BillingController extends Controller
{
    public function __construct(
        private BalanceService $balanceService
    ) {}

    /**
     * Get all available plans
     */
    public function plans(): JsonResponse
    {
        $plans = Plan::active()
            ->orderBy('sort_order')
            ->get();

        return response()->json([
            'plans' => $plans,
        ]);
    }

    /**
     * Get single plan details
     */
    public function plan(Plan $plan): JsonResponse
    {
        return response()->json([
            'plan' => $plan,
        ]);
    }

    /**
     * Get all available credit packages
     */
    public function creditPackages(): JsonResponse
    {
        $packages = CreditPackage::active()
            ->orderBy('sort_order')
            ->get()
            ->map(function ($package) {
                $package->total_credits = $package->total_credits;
                return $package;
            });

        return response()->json([
            'packages' => $packages,
        ]);
    }

    /**
     * Get current user's subscription
     */
    public function currentSubscription(Request $request): JsonResponse
    {
        $user = $request->user();
        $subscription = $user->activeSubscription()->with('plan')->first();

        return response()->json([
            'subscription' => $subscription,
            'has_active_subscription' => $subscription !== null,
        ]);
    }

    /**
     * Get user's billing history
     */
    public function history(Request $request): JsonResponse
    {
        $transactions = $request->user()
            ->transactions()
            ->orderByDesc('created_at')
            ->paginate(20);

        return response()->json($transactions);
    }

    /**
     * Get user's balance info
     */
    public function balance(Request $request): JsonResponse
    {
        $user = $request->user();

        return response()->json([
            'credit_balance' => $user->credit_balance,
            'partner_balance' => $user->partner_balance,
            'current_plan' => $user->getCurrentPlan(),
        ]);
    }
}