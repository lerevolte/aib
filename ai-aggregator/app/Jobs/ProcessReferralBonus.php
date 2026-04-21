<?php

namespace App\Jobs;

use App\Models\Payment;
use App\Services\ReferralService;
use Illuminate\Bus\Queueable;
use Illuminate\Contracts\Queue\ShouldQueue;
use Illuminate\Foundation\Bus\Dispatchable;
use Illuminate\Queue\InteractsWithQueue;
use Illuminate\Queue\SerializesModels;

class ProcessReferralBonus implements ShouldQueue
{
    use Dispatchable, InteractsWithQueue, Queueable, SerializesModels;

    public function __construct(
        private Payment $payment
    ) {}

    public function handle(ReferralService $referralService): void
    {
        // Проверяем что платёж всё ещё успешный
        if ($this->payment->status !== 'completed') {
            return;
        }

        $referralService->processPayment($this->payment);
    }
}