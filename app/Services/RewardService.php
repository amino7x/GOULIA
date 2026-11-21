<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;

class RewardService
{
    public function issueForSubmission(
        int $establishmentId,
        int $questionnaireId,
        int $submissionId,
        ?float $avg5,
        bool $isCritical
    ): ?array {
        $reward = DB::table('rewards')
            ->where('establishment_id', $establishmentId)
            ->where('active', true)
            ->where(function ($q) use ($questionnaireId) {
                $q->where('questionnaire_id', $questionnaireId)->orWhereNull('questionnaire_id');
            })
            ->orderByRaw('questionnaire_id IS NULL')
            ->first();

        if (! $reward) {
            return null;
        }

        if ($reward->min_rating !== null) {
            if ($isCritical || ($avg5 !== null && $avg5 < (float) $reward->min_rating)) {
                return null;
            }
        }

        $code = 'SAT-' . strtoupper(Str::random(6));
        while (DB::table('reward_codes')->where('code', $code)->exists()) {
            $code = 'SAT-' . strtoupper(Str::random(6));
        }

        $expiresAt = now()->addDays(max(1, (int) $reward->expires_in_days));

        DB::table('reward_codes')->insert([
            'reward_id' => $reward->id,
            'submission_id' => $submissionId,
            'code' => $code,
            'status' => 'active',
            'expires_at' => $expiresAt,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return [
            'code' => $code,
            'title' => $reward->title,
            'description' => $reward->description,
            'expires_at' => $expiresAt->format('d/m/Y'),
        ];
    }

    public function redeem(int $establishmentId, string $rawCode, int $userId): array
    {
        $code = strtoupper(trim($rawCode));

        $record = DB::table('reward_codes as rc')
            ->join('rewards as r', 'r.id', '=', 'rc.reward_id')
            ->where('r.establishment_id', $establishmentId)
            ->where('rc.code', $code)
            ->select('rc.*', 'r.title as reward_title', 'r.description as reward_description')
            ->first();

        if (! $record) {
            return ['valid' => false, 'status' => 'not_found', 'message' => 'Code coupon introuvable pour cet établissement.'];
        }

        if ($record->status === 'redeemed') {
            return [
                'valid' => false,
                'status' => 'redeemed',
                'message' => 'Ce coupon a déjà été utilisé le ' . substr((string) $record->redeemed_at, 0, 16) . '.',
                'reward_title' => $record->reward_title,
            ];
        }

        if ($record->expires_at && now()->greaterThan($record->expires_at)) {
            DB::table('reward_codes')->where('id', $record->id)->update(['status' => 'expired', 'updated_at' => now()]);
            return [
                'valid' => false,
                'status' => 'expired',
                'message' => 'Ce coupon est expiré.',
                'reward_title' => $record->reward_title,
            ];
        }

        DB::table('reward_codes')->where('id', $record->id)->update([
            'status' => 'redeemed',
            'redeemed_at' => now(),
            'redeemed_by' => $userId,
            'updated_at' => now(),
        ]);

        return [
            'valid' => true,
            'status' => 'redeemed',
            'code' => $record->code,
            'reward_title' => $record->reward_title,
            'reward_description' => $record->reward_description,
            'message' => 'Coupon validé avec succès !',
        ];
    }
}
