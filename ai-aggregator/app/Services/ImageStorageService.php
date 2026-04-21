<?php

namespace App\Services;

use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;

class ImageStorageService
{
    
    /**
     * Сохранение изображения из результата генерации
     */
    public function saveFromResult(array $result, string $folder = 'generations'): string
    {
        // Если есть бинарные данные (base64)
        if (!empty($result['binary'])) {
            $extension = $result['extension'] ?? 'jpg';
            $filename = "{$folder}/" . \Str::uuid() . ".{$extension}";
            
            \Storage::disk('public')->put($filename, base64_decode($result['binary']));
            
            return \Storage::disk('public')->url($filename);
        }
        
        // Если есть URL - скачиваем и сохраняем
        if (!empty($result['url'])) {
            return $this->saveFromUrl($result['url'], $folder);
        }
        
        throw new \RuntimeException('No image data in result');
    }

    /**
     * Сохранение изображения из URL
     */
    public function saveFromUrl(string $url, string $folder = 'generations'): string
    {
        try {
            $response = \Http::timeout(60)->get($url);
            
            if (!$response->successful()) {
                throw new \RuntimeException('Failed to download image');
            }
            
            $contentType = $response->header('Content-Type') ?? 'image/jpeg';
            $extension = match(true) {
                str_contains($contentType, 'png') => 'png',
                str_contains($contentType, 'gif') => 'gif',
                str_contains($contentType, 'webp') => 'webp',
                default => 'jpg',
            };
            
            $filename = "{$folder}/" . \Str::uuid() . ".{$extension}";
            
            \Storage::disk('public')->put($filename, $response->body());
            
            return \Storage::disk('public')->url($filename);
        } catch (\Exception $e) {
            \Log::error('Failed to save image from URL', ['url' => $url, 'error' => $e->getMessage()]);
            throw $e;
        }
    }

    /**
     * Сохраняет base64 изображение
     */
    public function saveFromBase64(string $base64, string $folder = 'generations', string $extension = 'png'): string
    {
        $imageData = base64_decode($base64);
        $filename = $folder . '/' . Str::uuid() . '.' . $extension;

        Storage::disk('public')->put($filename, $imageData);

        return Storage::disk('public')->url($filename);
    }

    /**
     * Определяет расширение файла из URL
     */
    protected function getExtensionFromUrl(string $url): ?string
    {
        $path = parse_url($url, PHP_URL_PATH);
        $extension = pathinfo($path, PATHINFO_EXTENSION);

        if (in_array(strtolower($extension), ['jpg', 'jpeg', 'png', 'gif', 'webp'])) {
            return strtolower($extension);
        }

        return null;
    }

    /**
     * Удаляет изображение
     */
    public function delete(string $url): bool
    {
        $path = str_replace(Storage::disk('public')->url(''), '', $url);
        
        if (Storage::disk('public')->exists($path)) {
            return Storage::disk('public')->delete($path);
        }

        return false;
    }
}