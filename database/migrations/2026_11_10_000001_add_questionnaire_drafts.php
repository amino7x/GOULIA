<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('questionnaires', function (Blueprint $table) {
            $table->json('draft_definition')->nullable();
            $table->string('draft_title')->nullable();
        });
    }

    public function down(): void
    {
        Schema::table('questionnaires', fn (Blueprint $table) => $table->dropColumn(['draft_definition', 'draft_title']));
    }
};
