<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('submissions', function (Blueprint $table) {
            $table->string('status', 20)->default('new')->index();
            $table->boolean('is_critical')->default(false)->index();
            $table->text('manager_notes')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('submissions', function (Blueprint $table) {
            $table->dropIndex(['status']);
            $table->dropIndex(['is_critical']);
            $table->dropColumn(['status', 'is_critical', 'manager_notes']);
        });
    }
};

