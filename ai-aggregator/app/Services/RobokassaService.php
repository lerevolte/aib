<?php

namespace App\Services;

use App\Models\Payment;

class RobokassaService
{
    protected string $merchantLogin;
    protected string $password1;
    protected string $password2;
    protected bool $testMode;

    public function __construct()
    {
        $this->merchantLogin = config('services.robokassa.merchant_login');
        $this->password1 = config('services.robokassa.password_1');
        $this->password2 = config('services.robokassa.password_2');
        $this->testMode = config('services.robokassa.test_mode', true);
    }

    /**
     * Генерация URL для оплаты
     */
    public function generatePaymentUrl(Payment $payment): string
    {
        $mrchLogin = $this->merchantLogin;
        $outSum = number_format($payment->amount, 2, '.', '');
        $invId = $payment->id;
        $desc = urlencode($payment->type === 'credit_package' ? 'Пополнение баланса' : 'Подписка');

        // Формируем подпись
        $signatureValue = md5("{$mrchLogin}:{$outSum}:{$invId}:{$this->password1}");

        $baseUrl = 'https://auth.robokassa.ru/Merchant/Index.aspx';

        $params = [
            'MerchantLogin' => $mrchLogin,
            'OutSum' => $outSum,
            'InvId' => $invId,
            'Description' => $desc,
            'SignatureValue' => $signatureValue,
            'Culture' => 'ru',
            'Encoding' => 'utf-8',
        ];

        if ($this->testMode) {
            $params['IsTest'] = 1;
        }

        return $baseUrl . '?' . http_build_query($params);
    }

    /**
     * Проверка подписи Result URL
     */
    public function verifyResultSignature(string $outSum, int $invId, string $signatureValue): bool
    {
        $mySignature = strtoupper(md5("{$outSum}:{$invId}:{$this->password2}"));
        return $mySignature === strtoupper($signatureValue);
    }

    /**
     * Проверка подписи Success URL
     */
    public function verifySuccessSignature(string $outSum, int $invId, string $signatureValue): bool
    {
        $mySignature = strtoupper(md5("{$outSum}:{$invId}:{$this->password1}"));
        return $mySignature === strtoupper($signatureValue);
    }
}