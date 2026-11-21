<?php

namespace App\Services;

use Illuminate\Support\Facades\DB;

class AuditService
{
    public static function log(
        int $establishmentId,
        ?int $userId,
        string $action,
        ?string $subjectType = null,
        ?int $subjectId = null,
        array $meta = []
    ): void {
        try {
            DB::table('audit_logs')->insert([
                'establishment_id' => $establishmentId,
                'user_id' => $userId,
                'action' => $action,
                'subject_type' => $subjectType,
                'subject_id' => $subjectId,
                'meta' => $meta ? json_encode($meta, JSON_THROW_ON_ERROR) : null,
                'created_at' => now(),
            ]);
        } catch (\Throwable) {
            // Never block business flow if audit logging fails
        }
    }
}
