<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use Illuminate\Http\Request;
use Illuminate\Http\JsonResponse;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class UploadController extends Controller
{
    public function tempImage(Request $request): JsonResponse
    {
        $request->validate([
            'image' => 'required|string',
        ]);

        $imageData = base64_decode($request->image);
        $filename = 'temp/' . Str::uuid() . '.jpg';

        Storage::disk('public')->put($filename, $imageData);

        return response()->json([
            'url' => Storage::disk('public')->url($filename),
        ]);
    }
}