<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Str;
use Laravel\Socialite\Facades\Socialite;

class SocialAuthController extends Controller
{
    /**
     * Redirect to Google OAuth
     */
    public function googleRedirect(): JsonResponse
    {
        $url = Socialite::driver('google')
            ->stateless()
            ->redirect()
            ->getTargetUrl();

        return response()->json(['url' => $url]);
    }

    /**
     * Handle Google callback
     */
    public function googleCallback(Request $request): JsonResponse
    {
        try {
            $googleUser = Socialite::driver('google')->stateless()->user();
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Google authentication failed',
                'error' => $e->getMessage(),
            ], 401);
        }

        $user = $this->findOrCreateGoogleUser($googleUser, $request->query('ref'));

        if ($user->isBanned()) {
            return response()->json([
                'message' => 'Your account has been banned.',
            ], 403);
        }

        $token = $user->createToken('auth-token')->plainTextToken;

        return response()->json([
            'message' => 'Login successful',
            'user' => $user,
            'token' => $token,
        ]);
    }

    /**
     * Handle Telegram Login Widget authentication
     */
    public function telegramCallback(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'id' => 'required|integer',
            'first_name' => 'required|string',
            'last_name' => 'nullable|string',
            'username' => 'nullable|string',
            'photo_url' => 'nullable|string',
            'auth_date' => 'required|integer',
            'hash' => 'required|string',
        ]);

        if (!$this->verifyTelegramAuth($validated)) {
            return response()->json([
                'message' => 'Telegram authentication failed',
            ], 401);
        }

        // Check if auth_date is not too old (24 hours)
        if (time() - $validated['auth_date'] > 86400) {
            return response()->json([
                'message' => 'Telegram authentication expired',
            ], 401);
        }

        $user = $this->findOrCreateTelegramUser($validated, $request->query('ref'));

        if ($user->isBanned()) {
            return response()->json([
                'message' => 'Your account has been banned.',
            ], 403);
        }

        $token = $user->createToken('auth-token')->plainTextToken;

        return response()->json([
            'message' => 'Login successful',
            'user' => $user,
            'token' => $token,
        ]);
    }

    /**
     * Handle Telegram Mini App authentication
     */
    public function telegramMiniApp(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'init_data' => 'required|string',
            'ref' => 'nullable|string',
        ]);

        $initData = $this->parseTelegramInitData($validated['init_data']);

        if (!$initData || !$this->verifyTelegramMiniAppAuth($validated['init_data'])) {
            return response()->json([
                'message' => 'Telegram Mini App authentication failed',
            ], 401);
        }

        $telegramUser = json_decode($initData['user'], true);

        $userData = [
            'id' => $telegramUser['id'],
            'first_name' => $telegramUser['first_name'] ?? '',
            'last_name' => $telegramUser['last_name'] ?? null,
            'username' => $telegramUser['username'] ?? null,
            'photo_url' => $telegramUser['photo_url'] ?? null,
        ];

        $user = $this->findOrCreateTelegramUser($userData, $validated['ref'] ?? null);

        if ($user->isBanned()) {
            return response()->json([
                'message' => 'Your account has been banned.',
            ], 403);
        }

        $token = $user->createToken('auth-token')->plainTextToken;

        return response()->json([
            'message' => 'Login successful',
            'user' => $user,
            'token' => $token,
        ]);
    }

    /**
     * Link Telegram account to existing user
     */
    public function linkTelegram(Request $request): JsonResponse
    {
        $validated = $request->validate([
            'id' => 'required|integer',
            'first_name' => 'required|string',
            'last_name' => 'nullable|string',
            'username' => 'nullable|string',
            'photo_url' => 'nullable|string',
            'auth_date' => 'required|integer',
            'hash' => 'required|string',
        ]);

        if (!$this->verifyTelegramAuth($validated)) {
            return response()->json([
                'message' => 'Telegram authentication failed',
            ], 401);
        }

        $existingUser = User::where('telegram_id', $validated['id'])->first();
        if ($existingUser && $existingUser->id !== $request->user()->id) {
            return response()->json([
                'message' => 'This Telegram account is already linked to another user',
            ], 409);
        }

        $request->user()->update([
            'telegram_id' => $validated['id'],
        ]);

        return response()->json([
            'message' => 'Telegram account linked successfully',
            'user' => $request->user()->fresh(),
        ]);
    }

    /**
     * Link Google account to existing user
     */
    public function linkGoogle(Request $request): JsonResponse
    {
        try {
            $googleUser = Socialite::driver('google')->stateless()->user();
        } catch (\Exception $e) {
            return response()->json([
                'message' => 'Google authentication failed',
            ], 401);
        }

        $existingUser = User::where('google_id', $googleUser->getId())->first();
        if ($existingUser && $existingUser->id !== $request->user()->id) {
            return response()->json([
                'message' => 'This Google account is already linked to another user',
            ], 409);
        }

        $request->user()->update([
            'google_id' => $googleUser->getId(),
            'avatar' => $request->user()->avatar ?? $googleUser->getAvatar(),
        ]);

        return response()->json([
            'message' => 'Google account linked successfully',
            'user' => $request->user()->fresh(),
        ]);
    }

    /**
     * Verify Telegram Login Widget hash
     */
    private function verifyTelegramAuth(array $data): bool
    {
        $botToken = config('services.telegram.bot_token');
        $hash = $data['hash'];
        unset($data['hash']);

        ksort($data);
        $dataCheckString = collect($data)
            ->map(fn($value, $key) => "$key=$value")
            ->implode("\n");

        $secretKey = hash('sha256', $botToken, true);
        $calculatedHash = hash_hmac('sha256', $dataCheckString, $secretKey);

        return hash_equals($calculatedHash, $hash);
    }

    /**
     * Verify Telegram Mini App initData
     */
    private function verifyTelegramMiniAppAuth(string $initData): bool
    {
        $botToken = config('services.telegram.bot_token');
        $parsed = $this->parseTelegramInitData($initData);

        if (!$parsed || !isset($parsed['hash'])) {
            return false;
        }

        $hash = $parsed['hash'];
        unset($parsed['hash']);

        ksort($parsed);
        $dataCheckString = collect($parsed)
            ->map(fn($value, $key) => "$key=$value")
            ->implode("\n");

        $secretKey = hash_hmac('sha256', $botToken, 'WebAppData', true);
        $calculatedHash = bin2hex(hash_hmac('sha256', $dataCheckString, $secretKey, true));

        return hash_equals($calculatedHash, $hash);
    }

    /**
     * Parse Telegram initData string
     */
    private function parseTelegramInitData(string $initData): ?array
    {
        parse_str($initData, $parsed);
        return !empty($parsed) ? $parsed : null;
    }

    /**
     * Find or create user from Google data
     */
    private function findOrCreateGoogleUser($googleUser, ?string $referralCode): User
    {
        $user = User::where('google_id', $googleUser->getId())
            ->orWhere('email', $googleUser->getEmail())
            ->first();

        if ($user) {
            $user->update([
                'google_id' => $googleUser->getId(),
                'avatar' => $user->avatar ?? $googleUser->getAvatar(),
            ]);
            return $user;
        }

        $referrer = null;
        if ($referralCode) {
            $referrer = User::where('referral_code', $referralCode)->first();
        }

        return User::create([
            'name' => $googleUser->getName(),
            'email' => $googleUser->getEmail(),
            'google_id' => $googleUser->getId(),
            'avatar' => $googleUser->getAvatar(),
            'password' => Hash::make(Str::random(24)),
            'referrer_id' => $referrer?->id,
            'email_verified_at' => now(),
        ]);
    }

    /**
     * Find or create user from Telegram data
     */
    private function findOrCreateTelegramUser(array $telegramUser, ?string $referralCode): User
    {
        $user = User::where('telegram_id', $telegramUser['id'])->first();

        if ($user) {
            $user->update([
                'avatar' => $user->avatar ?? ($telegramUser['photo_url'] ?? null),
            ]);
            return $user;
        }

        $referrer = null;
        if ($referralCode) {
            $referrer = User::where('referral_code', $referralCode)->first();
        }

        $name = trim(($telegramUser['first_name'] ?? '') . ' ' . ($telegramUser['last_name'] ?? ''));

        return User::create([
            'name' => $name ?: 'Telegram User',
            'telegram_id' => $telegramUser['id'],
            'avatar' => $telegramUser['photo_url'] ?? null,
            'referrer_id' => $referrer?->id,
        ]);
    }
}