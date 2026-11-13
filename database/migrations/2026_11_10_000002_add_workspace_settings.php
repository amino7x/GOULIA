<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        Schema::table('establishments', function (Blueprint $table) {
            $table->json('settings')->nullable();
            $table->boolean('active')->default(true);
        });
        Schema::table('users', fn (Blueprint $table) => $table->boolean('devmeca_admin')->default(false));
    }

    public function down(): void
    {
        Schema::table('users', fn (Blueprint $table) => $table->dropColumn('devmeca_admin'));
        Schema::table('establishments', fn (Blueprint $table) => $table->dropColumn(['settings', 'active']));
    }
};
