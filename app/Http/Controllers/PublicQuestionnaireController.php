<?php

namespace App\Http\Controllers;

use App\Services\AlertDispatcherService;
use App\Services\RewardService;
use App\Services\TaggingService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class PublicQuestionnaireController extends Controller
{
    public function show(Request $request, string $token)
    {
        $questionnaire = $this->published($token);
        $version = $this->latestVersion($questionnaire->id);

        $establishment = DB::table('establishments')->where('id', $questionnaire->establishment_id)->firstOrFail();
        $settings = json_decode($establishment->settings ?? '{}', true, flags: JSON_THROW_ON_ERROR);
        if (! empty($settings['logo_path'])) {
            $settings['logo_url'] = '/storage/' . ltrim($settings['logo_path'], '/');
        }

        $sourceCode = trim((string) $request->query('src', ''));
        if ($sourceCode !== '') {
            DB::table('tracking_sources')
                ->where('establishment_id', $questionnaire->establishment_id)
                ->where('code', $sourceCode)
                ->where('active', true)
                ->increment('scans_count');
        }

        return response()->view('survey', ['survey' => [
            'title' => $questionnaire->title,
            'establishment' => $establishment->name,
            'settings' => $settings,
            'questions' => $this->questions($version),
            'version' => $version->version,
            'endpoint' => route('questionnaire.submit', $token, false),
            'source' => $sourceCode ?: null,
            'kiosk' => $request->boolean('kiosk'),
        ]])->header('Cache-Control', 'private, no-store');
    }

    public function submit(
        Request $request,
        string $token,
        TaggingService $taggingService,
        RewardService $rewardService,
        AlertDispatcherService $alertDispatcher
    ) {
        $data = $request->validate([
            'version' => ['required', 'integer', 'min:1'],
            'key' => ['required', 'uuid'],
            'answers' => ['present', 'array'],
            'comments' => ['nullable', 'array'],
            'comments.*' => ['nullable', 'string', 'max:500'],
            'contact' => ['nullable', 'array:first_name,last_name,phone,email'],
            'contact.first_name' => ['nullable', 'string', 'max:100'],
            'contact.last_name' => ['nullable', 'string', 'max:100'],
            'contact.phone' => ['nullable', 'string', 'max:40'],
            'contact.email' => ['nullable', 'email', 'max:160'],
            'source' => ['nullable', 'string', 'max:64'],
            'locale' => ['nullable', Rule::in(['fr', 'en', 'ar'])],
            'consent_given' => ['nullable', 'boolean'],
        ]);

        $questionnaire = null;
        $isCritical = false;
        $reward = null;
        $criticalPayload = null;

        DB::transaction(function () use ($token, $data, $taggingService, $rewardService, &$questionnaire, &$isCritical, &$reward, &$criticalPayload) {
            $questionnaire = $this->published($token, lock: true);
            $version = DB::table('questionnaire_versions')
                ->where('questionnaire_id', $questionnaire->id)
                ->where('version', $data['version'])->first();

            $key = strtolower($data['key']);
            if ($version && DB::table('submissions')->where('questionnaire_version_id', $version->id)
                ->where('submission_key', $key)->exists()) {
                return;
            }

            $current = $this->latestVersion($questionnaire->id);
            abort_unless($version && $version->id === $current->id, 409, 'Ce questionnaire a changé. Rechargez la page.');

            $questions = $this->questions($current);
            $answers = $this->validatedAnswers($questions, $data['answers']);
            $comments = $this->cleanComments($questions, $data['comments'] ?? []);
            $contact = $this->cleanContact($data['contact'] ?? null);

            $isCritical = false;
            foreach ($questions as $q) {
                $val = $answers[$q['id']] ?? null;
                if (is_int($val)) {
                    if ((isset($q['icons']) || isset($q['stars']) || ($q['editorType'] ?? null) === 'stars') && $val <= 2) {
                        $isCritical = true;
                        break;
                    }
                    if (($q['type'] === 'single' && ($q['choices'] ?? []) === range(1, 10)) && $val <= 4) {
                        $isCritical = true;
                        break;
                    }
                }
                if ((($q['editorType'] ?? null) === 'boolean' || ($q['values'] ?? []) === ['yes', 'no']) && $val === 'no') {
                    $isCritical = true;
                    break;
                }
            }

            $analysis = $taggingService->analyze($questions, $answers, $comments, $isCritical);
            $sourceTag = isset($data['source']) && trim((string) $data['source']) !== '' ? trim((string) $data['source']) : null;
            $trackingSourceId = $sourceTag
                ? DB::table('tracking_sources')
                    ->where('establishment_id', $questionnaire->establishment_id)
                    ->where('code', $sourceTag)
                    ->value('id')
                : null;

            $submissionId = DB::table('submissions')->insertGetId([
                'questionnaire_version_id' => $current->id,
                'tracking_source_id' => $trackingSourceId,
                'source_tag' => $sourceTag,
                'locale' => $data['locale'] ?? 'fr',
                'submission_key' => $key,
                'status' => 'new',
                'sla_due_at' => $isCritical ? now()->addHours(24) : null,
                'is_critical' => $isCritical,
                'is_featured' => false,
                'sentiment' => $analysis['sentiment'],
                'tags' => $analysis['tags'] ? json_encode($analysis['tags'], JSON_THROW_ON_ERROR) : null,
                'answers' => json_encode($answers, JSON_THROW_ON_ERROR),
                'comments' => $comments ? json_encode($comments, JSON_THROW_ON_ERROR) : null,
                'contact' => $contact ? json_encode($contact, JSON_THROW_ON_ERROR) : null,
                'consent_given' => (bool) ($data['consent_given'] ?? ($contact !== null)),
            ]);

            $reward = $rewardService->issueForSubmission(
                $questionnaire->establishment_id,
                $questionnaire->id,
                $submissionId,
                $analysis['avg_5'],
                $isCritical
            );

            if ($isCritical) {
                $criticalPayload = [
                    'submission_id' => $submissionId,
                    'questionnaire' => $questionnaire->title,
                    'source' => $sourceTag,
                    'tags' => $analysis['tags'],
                    'contact' => $contact,
                    'comment' => current(array_filter($comments)) ?: null,
                ];
            }

            WorkspaceController::forgetStatsCache($questionnaire->establishment_id);
        });

        if ($questionnaire && $criticalPayload) {
            $alertDispatcher->dispatchCritical($questionnaire->establishment_id, $criticalPayload);
        }

        $googleUrl = null;
        if ($questionnaire && ! $isCritical) {
            $est = DB::table('establishments')->where('id', $questionnaire->establishment_id)->first(['settings']);
            $settings = json_decode($est->settings ?? '{}', true) ?: [];
            $integrations = $settings['integrations'] ?? [];
            if (! empty($integrations['google_redirect_enabled']) && ! empty($integrations['google_review_url'])) {
                $googleUrl = $integrations['google_review_url'];
            }
        }

        return response()->json([
            'saved' => true,
            'is_critical' => $isCritical,
            'google_review_url' => $googleUrl,
            'reward' => $reward,
        ]);
    }

    private function published(string $token, bool $lock = false): object
    {
        return DB::table('questionnaires')->where('public_token', $token)->where('status', 'published')
            ->whereExists(fn ($query) => $query->selectRaw('1')->from('establishments')
                ->whereColumn('establishments.id', 'questionnaires.establishment_id')->where('active', true))
            ->when($lock, fn ($query) => $query->lockForUpdate())->firstOrFail();
    }

    private function latestVersion(int $questionnaireId): object
    {
        return DB::table('questionnaire_versions')->where('questionnaire_id', $questionnaireId)
            ->latest('version')->firstOrFail();
    }

    private function questions(object $version): array
    {
        return json_decode($version->definition, true, flags: JSON_THROW_ON_ERROR);
    }

    private function validatedAnswers(array $questions, array $answers): array
    {
        $clean = [];
        $errors = [];

        if (array_diff_key($answers, array_flip(array_column($questions, 'id')))) {
            $errors['answers'] = 'Le formulaire contient une question inconnue.';
        }

        foreach ($questions as $question) {
            $id = $question['id'];
            $value = $answers[$id] ?? null;
            $optional = $question['optional'] ?? false;
            $allowed = $question['values'] ?? $question['choices'] ?? [];

            if ($optional && ($value === null || $value === '' || $value === [])) {
                continue;
            }

            $valid = match ($question['type']) {
                'text' => is_string($value) && trim($value) !== '' && mb_strlen($value) <= ($question['maxLength'] ?? 500),
                'single' => in_array($value, $allowed, true),
                'multiple' => is_array($value) && array_is_list($value)
                    && count($value) >= ($question['min'] ?? 1)
                    && count($value) <= ($question['max'] ?? count($allowed))
                    && collect($value)->every(fn ($option) => in_array($option, $allowed, true))
                    && count(array_unique($value, SORT_REGULAR)) === count($value),
                default => false,
            };

            if ($valid) {
                $clean[$id] = $value;
            } else {
                $errors["answers.$id"] = 'Vérifiez la réponse à cette question.';
            }
        }

        if ($errors) {
            throw ValidationException::withMessages($errors);
        }

        return $clean;
    }

    private function cleanComments(array $questions, array $comments): array
    {
        $allowed = array_flip(array_column(
            array_filter($questions, fn ($q) => ! empty($q['allow_comment'])),
            'id'
        ));
        $clean = [];
        foreach ($comments as $id => $text) {
            if (isset($allowed[$id]) && is_string($text) && trim($text) !== '') {
                $clean[$id] = mb_substr(trim($text), 0, 500);
            }
        }

        return $clean;
    }

    private function cleanContact(?array $contact): ?array
    {
        if (! $contact) {
            return null;
        }
        $clean = array_filter([
            'first_name' => isset($contact['first_name']) ? trim($contact['first_name']) : null,
            'last_name' => isset($contact['last_name']) ? trim($contact['last_name']) : null,
            'phone' => isset($contact['phone']) ? trim($contact['phone']) : null,
            'email' => isset($contact['email']) ? trim($contact['email']) : null,
        ], fn ($value) => $value !== null && $value !== '');

        return $clean ?: null;
    }
}
