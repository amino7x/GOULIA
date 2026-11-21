<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Http;
use Illuminate\Support\Facades\Log;

class AlertDispatcherService
{
    public function dispatchCritical(int $establishmentId, array $payload): void
    {
        $est = DB::table('establishments')->where('id', $establishmentId)->first(['name', 'settings']);
        if (! $est) {
            return;
        }

        $settings = json_decode($est->settings ?? '{}', true) ?: [];
        $integrations = $settings['integrations'] ?? [];

        if (! empty($integrations['webhook_enabled']) && ! empty($integrations['webhook_url'])) {
            $body = [
                'event' => 'submission.critical',
                'establishment' => $est->name,
                'timestamp' => now()->toIso8601String(),
                'data' => $payload,
            ];
            $secret = (string) ($integrations['api_key'] ?? config('app.key'));
            $signature = hash_hmac('sha256', json_encode($body), $secret);

            try {
                Http::timeout(3)
                    ->withHeaders(['X-Satisfaction-Signature' => $signature])
                    ->post($integrations['webhook_url'], $body);
            } catch (\Throwable $e) {
                Log::warning('Satisfaction+ webhook dispatch failed', [
                    'establishment_id' => $establishmentId,
                    'error' => $e->getMessage(),
                ]);
            }
        }
    }
}
