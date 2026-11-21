<?php

use Illuminate\Database\Migrations\Migration;
use Illuminate\Database\Schema\Blueprint;
use Illuminate\Support\Facades\Schema;

return new class extends Migration
{
    public function up(): void
    {
        if (! Schema::hasTable('tracking_sources')) {
            Schema::create('tracking_sources', function (Blueprint $table) {
                $table->id();
                $table->foreignId('establishment_id')->constrained()->cascadeOnDelete();
                $table->foreignId('questionnaire_id')->nullable()->constrained()->nullOnDelete();
                $table->string('code', 64);
                $table->string('label', 120);
                $table->string('category', 32)->default('table'); // table, room, staff, channel
                $table->unsignedInteger('scans_count')->default(0);
                $table->boolean('active')->default(true);
                $table->timestamps();
                $table->unique(['establishment_id', 'code']);
            });
        }

        if (! Schema::hasTable('rewards')) {
            Schema::create('rewards', function (Blueprint $table) {
                $table->id();
                $table->foreignId('establishment_id')->constrained()->cascadeOnDelete();
                $table->foreignId('questionnaire_id')->nullable()->constrained()->nullOnDelete();
                $table->string('title', 120);
                $table->text('description')->nullable();
                $table->unsignedInteger('expires_in_days')->default(30);
                $table->unsignedTinyInteger('min_rating')->nullable();
                $table->boolean('active')->default(true);
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('reward_codes')) {
            Schema::create('reward_codes', function (Blueprint $table) {
                $table->id();
                $table->foreignId('reward_id')->constrained()->cascadeOnDelete();
                $table->foreignId('submission_id')->constrained()->cascadeOnDelete();
                $table->string('code', 32)->unique();
                $table->string('status', 16)->default('active'); // active, redeemed, expired
                $table->timestamp('expires_at')->nullable();
                $table->timestamp('redeemed_at')->nullable();
                $table->foreignId('redeemed_by')->nullable()->constrained('users')->nullOnDelete();
                $table->timestamps();
                $table->index(['status', 'expires_at']);
            });
        }

        if (! Schema::hasTable('reply_templates')) {
            Schema::create('reply_templates', function (Blueprint $table) {
                $table->id();
                $table->foreignId('establishment_id')->constrained()->cascadeOnDelete();
                $table->string('title', 120);
                $table->string('channel', 16)->default('whatsapp'); // whatsapp, email
                $table->text('body');
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('campaigns')) {
            Schema::create('campaigns', function (Blueprint $table) {
                $table->id();
                $table->foreignId('establishment_id')->constrained()->cascadeOnDelete();
                $table->foreignId('questionnaire_id')->nullable()->constrained()->nullOnDelete();
                $table->string('name', 160);
                $table->string('channel', 16)->default('email'); // email, whatsapp, sms
                $table->string('status', 16)->default('draft'); // draft, active, completed
                $table->text('message')->nullable();
                $table->unsignedInteger('sent_count')->default(0);
                $table->unsignedInteger('completed_count')->default(0);
                $table->timestamp('scheduled_at')->nullable();
                $table->timestamps();
            });
        }

        if (! Schema::hasTable('audit_logs')) {
            Schema::create('audit_logs', function (Blueprint $table) {
                $table->id();
                $table->foreignId('establishment_id')->constrained()->cascadeOnDelete();
                $table->foreignId('user_id')->nullable()->constrained()->nullOnDelete();
                $table->string('action', 80);
                $table->string('subject_type', 60)->nullable();
                $table->unsignedBigInteger('subject_id')->nullable();
                $table->json('meta')->nullable();
                $table->timestamp('created_at')->useCurrent();
                $table->index(['establishment_id', 'created_at']);
            });
        }

        Schema::table('submissions', function (Blueprint $table) {
            if (! Schema::hasColumn('submissions', 'tracking_source_id')) {
                $table->foreignId('tracking_source_id')->nullable()->after('questionnaire_version_id')->constrained('tracking_sources')->nullOnDelete();
            }
            if (! Schema::hasColumn('submissions', 'source_tag')) {
                $table->string('source_tag', 64)->nullable()->after('tracking_source_id');
            }
            if (! Schema::hasColumn('submissions', 'locale')) {
                $table->string('locale', 8)->default('fr')->after('source_tag');
            }
            if (! Schema::hasColumn('submissions', 'assigned_to')) {
                $table->foreignId('assigned_to')->nullable()->after('status')->constrained('users')->nullOnDelete();
            }
            if (! Schema::hasColumn('submissions', 'sla_due_at')) {
                $table->timestamp('sla_due_at')->nullable()->after('assigned_to');
            }
            if (! Schema::hasColumn('submissions', 'resolved_at')) {
                $table->timestamp('resolved_at')->nullable()->after('sla_due_at');
            }
            if (! Schema::hasColumn('submissions', 'is_featured')) {
                $table->boolean('is_featured')->default(false)->after('is_critical');
            }
            if (! Schema::hasColumn('submissions', 'sentiment')) {
                $table->string('sentiment', 16)->nullable()->after('is_featured');
            }
            if (! Schema::hasColumn('submissions', 'tags')) {
                $table->json('tags')->nullable()->after('sentiment');
            }
            if (! Schema::hasColumn('submissions', 'consent_given')) {
                $table->boolean('consent_given')->default(false)->after('contact');
            }
        });
    }

    public function down(): void
    {
        Schema::table('submissions', function (Blueprint $table) {
            foreach (['tracking_source_id', 'assigned_to'] as $fk) {
                if (Schema::hasColumn('submissions', $fk)) {
                    $table->dropConstrainedForeignId($fk);
                }
            }
            $cols = array_filter(
                ['source_tag', 'locale', 'sla_due_at', 'resolved_at', 'is_featured', 'sentiment', 'tags', 'consent_given'],
                fn ($c) => Schema::hasColumn('submissions', $c)
            );
            if ($cols) {
                $table->dropColumn($cols);
            }
        });

        Schema::dropIfExists('audit_logs');
        Schema::dropIfExists('campaigns');
        Schema::dropIfExists('reply_templates');
        Schema::dropIfExists('reward_codes');
        Schema::dropIfExists('rewards');
        Schema::dropIfExists('tracking_sources');
    }
};
