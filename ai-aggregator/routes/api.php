<?php

use App\Http\Controllers\Api\AiModelController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\BillingController;
use App\Http\Controllers\Api\ChatController;
use App\Http\Controllers\Api\GenerationController;
use App\Http\Controllers\Api\PaymentController;
use App\Http\Controllers\Api\SocialAuthController;
use App\Http\Controllers\Api\ReferralController;
use App\Http\Controllers\Api\SeriesController;
use Illuminate\Support\Facades\Route;

// Public routes
Route::post('/register', [AuthController::class, 'register']);
Route::post('/login', [AuthController::class, 'login']);

// Google OAuth
Route::get('/auth/google', [SocialAuthController::class, 'googleRedirect']);
Route::get('/auth/google/callback', [SocialAuthController::class, 'googleCallback']);

// Telegram Auth
Route::post('/auth/telegram', [SocialAuthController::class, 'telegramCallback']);
Route::post('/auth/telegram/mini-app', [SocialAuthController::class, 'telegramMiniApp']);

// Public billing info
Route::get('/plans', [BillingController::class, 'plans']);
Route::get('/plans/{plan:slug}', [BillingController::class, 'plan']);
Route::get('/credit-packages', [BillingController::class, 'creditPackages']);

// Public AI models info
Route::get('/models', [AiModelController::class, 'index']);
Route::get('/models/{aiModel:slug}', [AiModelController::class, 'show']);

// Robokassa callbacks (без авторизации!)
Route::post('/robokassa/result', [PaymentController::class, 'robokassaResult']);
Route::get('/robokassa/success', [PaymentController::class, 'robokassaSuccess']);
Route::get('/robokassa/fail', [PaymentController::class, 'robokassaFail']);

// Protected routes
Route::middleware('auth:sanctum')->group(function () {
    // Auth
    Route::post('/logout', [AuthController::class, 'logout']);
    Route::get('/user', [AuthController::class, 'user']);
    Route::put('/user/profile', [AuthController::class, 'updateProfile']);
    Route::put('/user/password', [AuthController::class, 'updatePassword']);
    
    // Link social accounts
    Route::post('/link/telegram', [SocialAuthController::class, 'linkTelegram']);
    Route::get('/link/google/callback', [SocialAuthController::class, 'linkGoogle']);
    
    // Billing
    Route::get('/billing/subscription', [BillingController::class, 'currentSubscription']);
    Route::get('/billing/balance', [BillingController::class, 'balance']);
    Route::get('/billing/history', [BillingController::class, 'history']);
    
    // Payments
    Route::get('/payments/history', [PaymentController::class, 'history']);
    Route::post('/subscribe/{plan}', [PaymentController::class, 'subscribeInitiate']);
    Route::post('/purchase-credits/{creditPackage}', [PaymentController::class, 'purchaseCreditsInitiate']);
    Route::post('/payments/{payment}/simulate-success', [PaymentController::class, 'simulateSuccess']);
    
    
    // AI Models
    Route::post('/models/{aiModel:slug}/estimate', [AiModelController::class, 'estimateCost']);
    
    // Chats
    Route::get('/chats', [ChatController::class, 'index']);
    Route::post('/chats', [ChatController::class, 'store']);
    Route::get('/chats/{chat}', [ChatController::class, 'show']);
    Route::put('/chats/{chat}', [ChatController::class, 'update']);
    Route::delete('/chats/{chat}', [ChatController::class, 'destroy']);
    Route::post('/chats/{chat}/messages', [ChatController::class, 'sendMessage']);
    Route::post('/chats/{chat}/stream', [ChatController::class, 'streamMessage']);
    
    // Generations
    Route::get('/generations', [GenerationController::class, 'index']);
    Route::get('/generations/image-models', [GenerationController::class, 'imageModels']);
    Route::post('/generations/image', [GenerationController::class, 'generateImage']);
    Route::post('/generations/edit', [GenerationController::class, 'editImage']);
    Route::get('/generations/video-models', [GenerationController::class, 'videoModels']);
    Route::post('/generations/video', [GenerationController::class, 'generateVideo']);

    Route::get('/generations/{generation}', [GenerationController::class, 'show']);
    Route::put('/generations/{generation}', [GenerationController::class, 'update']);
    Route::delete('/generations/{generation}', [GenerationController::class, 'destroy']);

    Route::prefix('series')->group(function () {
        // Статические роуты
        Route::get('/voices', [SeriesController::class, 'getVoices']);
        Route::get('/music-styles', [SeriesController::class, 'getMusicStyles']);
        
        // CRUD
        Route::get('/', [SeriesController::class, 'index']);
        Route::post('/', [SeriesController::class, 'store']);
        Route::get('/{series}', [SeriesController::class, 'show']);
        Route::put('/{series}', [SeriesController::class, 'update']);
        Route::delete('/{series}', [SeriesController::class, 'destroy']);
        
        // Concept & Episodes
        Route::post('/{series}/generate-concept', [SeriesController::class, 'generateConcept']);
        Route::post('/{series}/regenerate-episodes', [SeriesController::class, 'regenerateEpisodes']);
        Route::post('/{series}/confirm-characters', [SeriesController::class, 'confirmCharacters']);

        // Characters
        Route::post('/{series}/characters', [SeriesController::class, 'storeCharacter']);
        Route::put('/characters/{character}', [SeriesController::class, 'updateCharacter']);
        Route::put('/characters/{character}/voice', [SeriesController::class, 'setCharacterVoice']);
        Route::post('/characters/{character}/generate-image', [SeriesController::class, 'generateCharacterImage']);
        Route::post('/characters/{character}/upload-image', [SeriesController::class, 'uploadCharacterImage']);
        Route::delete('/characters/{character}/image', [SeriesController::class, 'deleteCharacterImage']);
        Route::delete('/characters/{character}', [SeriesController::class, 'destroyCharacter']);


        // Episodes
        Route::post('/{series}/episodes', [SeriesController::class, 'storeEpisode']);
        Route::get('/episodes/{episode}', [SeriesController::class, 'showEpisode']);
        Route::post('/episodes/{episode}/generate-script', [SeriesController::class, 'generateScript']);
        Route::post('/episodes/{episode}/merge', [SeriesController::class, 'mergeEpisode']);
        Route::put('/episodes/{episode}/reorder-scenes', [SeriesController::class, 'reorderScenes']);

        // Scenes
        Route::post('/episodes/{episode}/scenes', [SeriesController::class, 'storeScene']);
        Route::put('/scenes/{scene}', [SeriesController::class, 'updateScene']);
        Route::post('/scenes/{scene}/upload-reference', [SeriesController::class, 'uploadSceneReference']);
        Route::post('/scenes/{scene}/upload-image', [SeriesController::class, 'uploadSceneImage']);
        Route::post('/scenes/{scene}/generate-image', [SeriesController::class, 'generateSceneImage']);
        Route::post('/scenes/{scene}/generate-video', [SeriesController::class, 'generateSceneVideo']);
        Route::post('/scenes/{scene}/generate-voice', [SeriesController::class, 'generateSceneVoice']);
        Route::post('/scenes/{scene}/add-music', [SeriesController::class, 'addSceneMusic']);
        Route::post('/scenes/{scene}/generate-lipsync', [SeriesController::class, 'generateSceneLipSync']);
        Route::post('/scenes/{scene}/build-final', [SeriesController::class, 'buildFinalScene']);
        Route::delete('/scenes/{scene}', [SeriesController::class, 'destroyScene']);
    });


    // Referral Program
    Route::prefix('referral')->group(function () {
        Route::get('/stats', [ReferralController::class, 'stats']);
        Route::get('/referrals', [ReferralController::class, 'referrals']);
        Route::get('/earnings', [ReferralController::class, 'earnings']);
        Route::post('/withdraw', [ReferralController::class, 'withdraw']);
        Route::get('/withdrawals', [ReferralController::class, 'withdrawals']);
    });

    Route::post('/upload-temp-image', [App\Http\Controllers\Api\UploadController::class, 'tempImage']);
});