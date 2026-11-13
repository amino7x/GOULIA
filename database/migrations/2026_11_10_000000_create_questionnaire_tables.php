<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::create('establishments', function (Blueprint $table) {
            $table->id();
            $table->string('name');
            $table->timestamps();
        });

        Schema::create('establishment_members', function (Blueprint $table) {
            $table->foreignId('establishment_id')->constrained();
            $table->foreignId('user_id')->constrained();
            $table->string('role', 32);
            $table->primary(['establishment_id', 'user_id']);
        });

        Schema::create('questionnaires', function (Blueprint $table) {
            $table->id();
            $table->foreignId('establishment_id')->constrained();
            $table->string('title');
            $table->string('status', 16)->default('draft');
            $table->string('public_token', 64)->nullable()->unique();
            $table->timestamps();
        });

        Schema::create('questionnaire_versions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('questionnaire_id')->constrained();
            $table->unsignedInteger('version');
            $table->json('definition');
            $table->timestamps();
            $table->unique(['questionnaire_id', 'version']);
        });

        Schema::create('submissions', function (Blueprint $table) {
            $table->id();
            $table->foreignId('questionnaire_version_id')->constrained();
            $table->uuid('submission_key');
            $table->json('answers');
            $table->timestamp('submitted_at')->useCurrent();
            $table->unique(['questionnaire_version_id', 'submission_key']);
            $table->index(['questionnaire_version_id', 'submitted_at']);
        });
    }

    public function down(): void
    {
        Schema::dropIfExists('submissions');
        Schema::dropIfExists('questionnaire_versions');
        Schema::dropIfExists('questionnaires');
        Schema::dropIfExists('establishment_members');
        Schema::dropIfExists('establishments');
    }
};
