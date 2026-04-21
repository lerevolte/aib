<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\CreditPackage;
use App\Models\Payment;
use App\Models\Plan;
use App\Services\CreditPackageService;
use App\Services\RobokassaService;
use App\Services\SubscriptionService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Http\Response;

class PaymentController extends Controller
{
    public function __construct(
        private SubscriptionService $subscriptionService,
        private CreditPackageService $creditPackageService,
        private RobokassaService $robokassa
    ) {}

    /**
     * Initiate subscription payment or switch plan
     */
    public function subscribeInitiate(Request $request, Plan $plan): JsonResponse
    {
        $user = $request->user();
        $currentSubscription = $user->subscription;

        // Бесплатный тариф — активируем сразу
        if ($plan->price <= 0) {
            return $this->switchToFreePlan($user, $plan, $currentSubscription);
        }

        // Уже на этом тарифе
        if ($currentSubscription && $currentSubscription->plan_id === $plan->id) {
            return response()->json(['message' => 'Вы уже на этом тарифе'], 400);
        }

        // Рассчитываем сумму к оплате
        $paymentAmount = $this->calculatePaymentAmount($user, $plan, $currentSubscription);

        // Если сумма 0 или отрицательная — переход в конце периода
        if ($paymentAmount <= 0) {
            return $this->scheduleDowngrade($user, $plan, $currentSubscription);
        }

        // Создаём платёж
        $payment = Payment::create([
            'user_id' => $user->id,
            'payment_provider' => 'robokassa',
            'amount' => $paymentAmount,
            'currency' => 'RUB',
            'status' => 'pending',
            'type' => 'subscription',
            'payable_type' => Plan::class,
            'payable_id' => $plan->id,
            'metadata' => [
                'original_price' => $plan->price,
                'prorated' => $paymentAmount != $plan->price,
            ],
        ]);

        $paymentUrl = $this->robokassa->generatePaymentUrl($payment);

        return response()->json([
            'payment_id' => $payment->id,
            'payment_url' => $paymentUrl,
            'amount' => $paymentAmount,
            'original_price' => $plan->price,
            'currency' => 'RUB',
            'message' => $paymentAmount != $plan->price 
                ? 'Сумма рассчитана с учётом оставшихся дней текущей подписки'
                : null,
        ]);
    }

    /**
     * Переход на бесплатный тариф
     */
    private function switchToFreePlan($user, Plan $plan, $currentSubscription): JsonResponse
    {
        // Если есть активная платная подписка — откладываем переход
        if ($currentSubscription && $currentSubscription->plan->price > 0 && $currentSubscription->ends_at > now()) {
            $currentSubscription->update([
                'scheduled_plan_id' => $plan->id,
                'auto_renew' => false,
            ]);

            return response()->json([
                'message' => 'Переход на бесплатный тариф запланирован',
                'switch_date' => $currentSubscription->ends_at->format('d.m.Y'),
                'current_plan' => $currentSubscription->plan->name,
                'new_plan' => $plan->name,
            ]);
        }

        // Активируем бесплатный тариф сразу
        $subscription = $this->subscriptionService->subscribe($user, $plan, 'free', null);

        return response()->json([
            'message' => 'Тариф активирован',
            'subscription' => $subscription->load('plan'),
            'user' => $user->fresh(),
        ]);
    }

    /**
     * Расчёт суммы к оплате с учётом пропорции
     */
    private function calculatePaymentAmount($user, Plan $newPlan, $currentSubscription): float
    {
        // Нет текущей подписки или она бесплатная — полная цена
        if (!$currentSubscription || $currentSubscription->plan->price <= 0) {
            return $newPlan->price;
        }

        // Подписка истекла — полная цена
        if ($currentSubscription->ends_at <= now()) {
            return $newPlan->price;
        }

        // Рассчитываем остаток от текущей подписки
        $totalDays = $currentSubscription->starts_at->diffInDays($currentSubscription->ends_at);
        $remainingDays = now()->diffInDays($currentSubscription->ends_at);
        
        if ($totalDays <= 0) {
            return $newPlan->price;
        }

        $dailyRateCurrent = $currentSubscription->plan->price / $totalDays;
        $unusedValue = $dailyRateCurrent * $remainingDays;

        $dailyRateNew = $newPlan->price / 30; // Предполагаем 30 дней
        $newPlanCostForRemaining = $dailyRateNew * $remainingDays;

        // Доплата = стоимость нового за оставшиеся дни - неиспользованная стоимость старого
        $prorated = $newPlanCostForRemaining - $unusedValue;

        // Минимум 0 (не возвращаем деньги через этот метод)
        return max(0, round($prorated, 2));
    }

    /**
     * Запланировать переход на более дешёвый тариф
     */
    private function scheduleDowngrade($user, Plan $newPlan, $currentSubscription): JsonResponse
    {
        $currentSubscription->update([
            'scheduled_plan_id' => $newPlan->id,
            'auto_renew' => false,
        ]);

        return response()->json([
            'message' => 'Переход запланирован на конец текущего периода',
            'switch_date' => $currentSubscription->ends_at->format('d.m.Y'),
            'current_plan' => $currentSubscription->plan->name,
            'new_plan' => $newPlan->name,
            'requires_payment' => false,
        ]);
    }

    /**
     * Initiate credit package payment
     */
    public function purchaseCreditsInitiate(Request $request, CreditPackage $creditPackage): JsonResponse
    {
        $user = $request->user();

        $payment = Payment::create([
            'user_id' => $user->id,
            'payment_provider' => 'robokassa',
            'amount' => $creditPackage->price,
            'currency' => $creditPackage->currency ?? 'RUB',
            'status' => 'pending',
            'type' => 'credit_package',
            'payable_type' => CreditPackage::class,
            'payable_id' => $creditPackage->id,
        ]);

        $paymentUrl = $this->robokassa->generatePaymentUrl($payment);

        return response()->json([
            'payment_id' => $payment->id,
            'payment_url' => $paymentUrl,
            'amount' => $creditPackage->price,
            'currency' => $creditPackage->currency ?? 'RUB',
        ]);
    }

    /**
     * Robokassa Result URL
     */
    public function robokassaResult(Request $request): Response
    {
        \Log::info('Robokassa Result', $request->all());

        $outSum = $request->input('OutSum');
        $invId = (int) $request->input('InvId');
        $signatureValue = $request->input('SignatureValue');

        if (!$this->robokassa->verifyResultSignature($outSum, $invId, $signatureValue)) {
            \Log::warning('Robokassa: Invalid signature', $request->all());
            return response('Invalid signature', 400);
        }

        $payment = Payment::find($invId);

        if (!$payment) {
            return response('Payment not found', 404);
        }

        if ($payment->status === 'completed') {
            return response("OK{$invId}");
        }

        try {
            $this->processPayment($payment, $request->all());
            return response("OK{$invId}");
        } catch (\Exception $e) {
            \Log::error('Robokassa payment failed', ['error' => $e->getMessage()]);
            return response('Error', 500);
        }
    }

    /**
     * Robokassa Success URL
     */
    public function robokassaSuccess(Request $request): JsonResponse
    {
        $invId = (int) $request->input('InvId');
        $payment = Payment::find($invId);

        return response()->json([
            'success' => true,
            'payment' => $payment,
        ]);
    }

    /**
     * Robokassa Fail URL
     */
    public function robokassaFail(Request $request): JsonResponse
    {
        $invId = (int) $request->input('InvId');
        $payment = Payment::find($invId);

        if ($payment && $payment->status === 'pending') {
            $payment->update(['status' => 'failed']);
        }

        return response()->json(['success' => false]);
    }

    /**
     * Simulate payment (testing only)
     */
    public function simulateSuccess(Request $request, Payment $payment): JsonResponse
    {
        if (app()->environment('production') && !config('services.robokassa.test_mode')) {
            return response()->json(['message' => 'Not allowed'], 403);
        }

        if ($payment->user_id !== $request->user()->id) {
            return response()->json(['message' => 'Unauthorized'], 403);
        }

        if ($payment->status !== 'pending') {
            return response()->json(['message' => 'Already processed'], 400);
        }

        $this->processPayment($payment, ['test' => true]);

        return response()->json([
            'message' => 'Payment processed',
            'user' => $payment->user->fresh()->load('subscription.plan'),
        ]);
    }

    /**
     * Process completed payment
     */
    private function processPayment(Payment $payment, array $data = []): void
    {
        $payment->update([
            'status' => 'completed',
            'payment_provider_id' => $data['InvId'] ?? 'processed_' . time(),
            'metadata' => array_merge($payment->metadata ?? [], ['provider_data' => $data]),
        ]);

        if ($payment->type === 'subscription') {
            $plan = Plan::find($payment->payable_id);
            $this->subscriptionService->subscribe(
                $payment->user,
                $plan,
                $payment->payment_provider,
                $payment->payment_provider_id
            );
        }

        if ($payment->type === 'credit_package') {
            $package = CreditPackage::find($payment->payable_id);
            $this->creditPackageService->purchase($payment->user, $package, $payment);
        }

        \App\Jobs\ProcessReferralBonus::dispatch($payment)->delay(now()->addMinutes(10));
    }

    /**
     * Payment history
     */
    public function history(Request $request): JsonResponse
    {
        $payments = $request->user()
            ->payments()
            ->orderBy('created_at', 'desc')
            ->paginate(20);

        return response()->json($payments);
    }
}