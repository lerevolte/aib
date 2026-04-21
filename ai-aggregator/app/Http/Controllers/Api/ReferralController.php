<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Services\ReferralService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class ReferralController extends Controller
{
    public function __construct(
        private ReferralService $referralService
    ) {}

    /**
     * Получение статистики партнёрской программы
     */
    public function stats(Request $request): JsonResponse
    {
        $stats = $this->referralService->getStats($request->user());

        return response()->json($stats);
    }

    /**
     * Список рефералов
     */


    public function referrals(Request $request)
    {
        $level = $request->get('level', 1);
        $referrals = $this->referralService->getReferrals(
            $request->user(),
            (int) $level,
            $request->get('per_page', 20)
        );

        return response()->json([
            'referrals' => $referrals,
            'level' => $level,
        ]);
    }

    /**
     * История начислений
     */
    public function earnings(Request $request)
    {
        $earnings = $this->referralService->getEarningsHistory(
            $request->user(),
            $request->get('per_page', 20)
        );

        return response()->json([
            'earnings' => $earnings,
        ]);
    }

    /**
     * Создание заявки на вывод
     */
    public function withdraw(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'amount' => 'required|numeric|min:10',
            'method' => 'required|string|in:bank_transfer,crypto,internal_transfer',
            'payment_details' => 'required_unless:method,internal_transfer|array',
            'payment_details.wallet_address' => 'required_if:method,crypto|string',
            'payment_details.bank_name' => 'required_if:method,bank_transfer|string',
            'payment_details.account_number' => 'required_if:method,bank_transfer|string',
        ]);

        try {
            // Если internal_transfer — переводим на основной баланс
            if ($validated['method'] === 'internal_transfer') {
                $this->referralService->transferToMainBalance(
                    $request->user(),
                    $validated['amount']
                );

                return response()->json([
                    'message' => 'Successfully transferred to main balance',
                    'user' => $request->user()->fresh(),
                ]);
            }

            // Иначе создаём заявку на вывод
            $withdrawal = $this->referralService->createWithdrawal(
                $request->user(),
                $validated['amount'],
                $validated['method'],
                $validated['payment_details'] ?? []
            );

            return response()->json([
                'message' => 'Withdrawal request created',
                'withdrawal' => $withdrawal,
            ], 201);
        } catch (\RuntimeException $e) {
            return response()->json([
                'message' => $e->getMessage(),
            ], 400);
        }
    }

    /**
     * История заявок на вывод
     */
    public function withdrawals(Request $request): JsonResponse
    {
        $withdrawals = $request->user()
            ->withdrawalRequests()
            ->orderByDesc('created_at')
            ->paginate(20);

        return response()->json($withdrawals);
    }
}