<?php

namespace App\Http\Controllers;

use App\Services\AuditService;
use App\Services\RewardService;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class V2FeatureController extends Controller
{
    /* =========================================================================
       1. TRACKING SOURCES (QR / TABLES / ROOMS / STAFF / CHANNELS)
    ========================================================================= */
    public function listSources(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);

        $sources = DB::table('tracking_sources as ts')
            ->leftJoin('questionnaires as q', 'q.id', '=', 'ts.questionnaire_id')
            ->where('ts.establishment_id', $establishment)
            ->orderByDesc('ts.id')
            ->get(['ts.*', 'q.title as questionnaire_title', 'q.public_token']);

        $counts = DB::table('submissions')
            ->whereIn('tracking_source_id', $sources->pluck('id'))
            ->groupBy('tracking_source_id')
            ->pluck(DB::raw('count(*)'), 'tracking_source_id');

        $sources = $sources->map(function ($s) use ($counts) {
            $s->submissions_count = (int) ($counts[$s->id] ?? 0);
            return $s;
        });

        return response()->json($sources)->header('Cache-Control', 'private, no-store');
    }

    public function createSource(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        $data = $request->validate([
            'label' => ['required', 'string', 'max:120'],
            'code' => ['nullable', 'string', 'max:64'],
            'category' => ['required', Rule::in(['table', 'room', 'staff', 'channel'])],
            'questionnaire_id' => ['nullable', 'integer'],
        ]);

        $code = Str::slug($data['code'] ?: $data['label']);
        if ($code === '') {
            $code = 'src-' . strtolower(Str::random(6));
        }

        if (DB::table('tracking_sources')->where('establishment_id', $establishment)->where('code', $code)->exists()) {
            $code .= '-' . strtolower(Str::random(3));
        }

        $id = DB::table('tracking_sources')->insertGetId([
            'establishment_id' => $establishment,
            'questionnaire_id' => $data['questionnaire_id'] ?? null,
            'code' => $code,
            'label' => $data['label'],
            'category' => $data['category'],
            'scans_count' => 0,
            'active' => true,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        AuditService::log($establishment, $request->user()->id, 'source.created', 'tracking_source', $id, ['code' => $code]);

        return response()->json(['id' => $id, 'code' => $code], 201);
    }

    public function deleteSource(Request $request, int $establishment, int $source)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        DB::table('tracking_sources')
            ->where('establishment_id', $establishment)
            ->where('id', $source)
            ->delete();

        return response()->noContent();
    }

    /* =========================================================================
       2. REWARDS & COUPONS
    ========================================================================= */
    public function listRewards(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);

        $rewards = DB::table('rewards as r')
            ->leftJoin('questionnaires as q', 'q.id', '=', 'r.questionnaire_id')
            ->where('r.establishment_id', $establishment)
            ->orderByDesc('r.id')
            ->get(['r.*', 'q.title as questionnaire_title']);

        $recentCodes = DB::table('reward_codes as rc')
            ->join('rewards as r', 'r.id', '=', 'rc.reward_id')
            ->where('r.establishment_id', $establishment)
            ->orderByDesc('rc.id')
            ->limit(25)
            ->get(['rc.id', 'rc.code', 'rc.status', 'rc.expires_at', 'rc.redeemed_at', 'rc.created_at', 'r.title as reward_title']);

        return response()->json([
            'rewards' => $rewards,
            'recent_codes' => $recentCodes,
        ])->header('Cache-Control', 'private, no-store');
    }

    public function saveReward(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        $data = $request->validate([
            'id' => ['nullable', 'integer'],
            'title' => ['required', 'string', 'max:120'],
            'description' => ['nullable', 'string', 'max:500'],
            'questionnaire_id' => ['nullable', 'integer'],
            'expires_in_days' => ['required', 'integer', 'min:1', 'max:365'],
            'min_rating' => ['nullable', 'integer', 'min:1', 'max:5'],
            'active' => ['nullable', 'boolean'],
        ]);

        $payload = [
            'establishment_id' => $establishment,
            'questionnaire_id' => $data['questionnaire_id'] ?? null,
            'title' => $data['title'],
            'description' => $data['description'] ?? null,
            'expires_in_days' => $data['expires_in_days'],
            'min_rating' => $data['min_rating'] ?? null,
            'active' => (bool) ($data['active'] ?? true),
            'updated_at' => now(),
        ];

        if (! empty($data['id'])) {
            DB::table('rewards')
                ->where('establishment_id', $establishment)
                ->where('id', $data['id'])
                ->update($payload);
            $id = (int) $data['id'];
        } else {
            $payload['created_at'] = now();
            $id = DB::table('rewards')->insertGetId($payload);
        }

        AuditService::log($establishment, $request->user()->id, 'reward.saved', 'reward', $id, ['title' => $data['title']]);

        return response()->json(['id' => $id]);
    }

    public function deleteReward(Request $request, int $establishment, int $reward)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        DB::table('rewards')->where('establishment_id', $establishment)->where('id', $reward)->delete();

        return response()->noContent();
    }

    public function redeemCoupon(Request $request, int $establishment, RewardService $rewardService)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        $data = $request->validate(['code' => ['required', 'string', 'max:32']]);
        $result = $rewardService->redeem($establishment, $data['code'], $request->user()->id);

        if ($result['valid']) {
            AuditService::log($establishment, $request->user()->id, 'coupon.redeemed', 'reward_code', null, ['code' => $result['code']]);
        }

        return response()->json($result, $result['valid'] ? 200 : 422);
    }

    /* =========================================================================
       3. REPLY TEMPLATES (WHATSAPP / EMAIL)
    ========================================================================= */
    public function listTemplates(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);
        $items = DB::table('reply_templates')
            ->where('establishment_id', $establishment)
            ->orderByDesc('id')
            ->get();

        return response()->json($items)->header('Cache-Control', 'private, no-store');
    }

    public function saveTemplate(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        $data = $request->validate([
            'title' => ['required', 'string', 'max:120'],
            'channel' => ['required', Rule::in(['whatsapp', 'email'])],
            'body' => ['required', 'string', 'max:1500'],
        ]);

        $id = DB::table('reply_templates')->insertGetId([
            'establishment_id' => $establishment,
            'title' => $data['title'],
            'channel' => $data['channel'],
            'body' => $data['body'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return response()->json(['id' => $id], 201);
    }

    public function deleteTemplate(Request $request, int $establishment, int $template)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        DB::table('reply_templates')->where('establishment_id', $establishment)->where('id', $template)->delete();

        return response()->noContent();
    }

    /* =========================================================================
       4. SUBMISSION TICKET ASSIGNMENT, FEATURED WALL & RGPD ANONYMIZATION
    ========================================================================= */
    public function assignSubmission(Request $request, int $submission)
    {
        $data = $request->validate(['assigned_to' => ['nullable', 'integer']]);
        $sub = $this->findSubmissionEstablishment($submission);
        $this->authorizeMembership($request, $sub->establishment_id, write: true);

        if (! empty($data['assigned_to'])) {
            $validMember = DB::table('establishment_members')
                ->where('establishment_id', $sub->establishment_id)
                ->where('user_id', $data['assigned_to'])
                ->exists();
            abort_unless($validMember, 422, 'Ce collaborateur ne fait pas partie de cet établissement.');
        }

        DB::table('submissions')->where('id', $submission)->update([
            'assigned_to' => $data['assigned_to'] ?: null,
        ]);

        AuditService::log($sub->establishment_id, $request->user()->id, 'submission.assigned', 'submission', $submission, [
            'assigned_to' => $data['assigned_to'] ?: null,
        ]);

        return response()->json(['saved' => true]);
    }

    public function toggleFeatured(Request $request, int $submission)
    {
        $data = $request->validate(['is_featured' => ['required', 'boolean']]);
        $sub = $this->findSubmissionEstablishment($submission);
        $this->authorizeMembership($request, $sub->establishment_id, write: true);

        DB::table('submissions')->where('id', $submission)->update([
            'is_featured' => (bool) $data['is_featured'],
        ]);

        AuditService::log($sub->establishment_id, $request->user()->id, 'submission.featured', 'submission', $submission, [
            'is_featured' => (bool) $data['is_featured'],
        ]);

        return response()->json(['saved' => true, 'is_featured' => (bool) $data['is_featured']]);
    }

    public function listFeatured(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);

        $rows = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->where('q.establishment_id', $establishment)
            ->where('s.is_featured', true)
            ->orderByDesc('s.id')
            ->limit(30)
            ->get(['s.id', 's.submitted_at', 's.answers', 's.comments', 's.contact', 's.tags', 's.sentiment', 'v.definition', 'q.title as questionnaire']);

        $items = $rows->map(fn ($r) => $this->formatPublicReview($r));

        return response()->json($items)->header('Cache-Control', 'private, no-store');
    }

    public function anonymizeClient(Request $request, int $submission)
    {
        $sub = $this->findSubmissionEstablishment($submission);
        $this->authorizeMembership($request, $sub->establishment_id, write: true);

        DB::table('submissions')->where('id', $submission)->update([
            'contact' => null,
            'consent_given' => false,
        ]);

        AuditService::log($sub->establishment_id, $request->user()->id, 'client.anonymized', 'submission', $submission);

        return response()->json(['anonymized' => true]);
    }

    /* =========================================================================
       5. CAMPAIGNS, AUDIT LOGS & MULTI-SITE BENCHMARK
    ========================================================================= */
    public function listCampaigns(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);
        $items = DB::table('campaigns as c')
            ->leftJoin('questionnaires as q', 'q.id', '=', 'c.questionnaire_id')
            ->where('c.establishment_id', $establishment)
            ->orderByDesc('c.id')
            ->get(['c.*', 'q.title as questionnaire_title', 'q.public_token']);

        return response()->json($items)->header('Cache-Control', 'private, no-store');
    }

    public function createCampaign(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        $data = $request->validate([
            'name' => ['required', 'string', 'max:160'],
            'questionnaire_id' => ['nullable', 'integer'],
            'channel' => ['required', Rule::in(['email', 'whatsapp', 'sms'])],
            'message' => ['nullable', 'string', 'max:1000'],
            'sent_count' => ['nullable', 'integer', 'min:0'],
        ]);

        $id = DB::table('campaigns')->insertGetId([
            'establishment_id' => $establishment,
            'questionnaire_id' => $data['questionnaire_id'] ?? null,
            'name' => $data['name'],
            'channel' => $data['channel'],
            'status' => 'active',
            'message' => $data['message'] ?? null,
            'sent_count' => (int) ($data['sent_count'] ?? 0),
            'completed_count' => 0,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        AuditService::log($establishment, $request->user()->id, 'campaign.created', 'campaign', $id, ['name' => $data['name']]);

        return response()->json(['id' => $id], 201);
    }

    public function deleteCampaign(Request $request, int $establishment, int $campaign)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        DB::table('campaigns')->where('establishment_id', $establishment)->where('id', $campaign)->delete();

        return response()->noContent();
    }

    public function listAuditLogs(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);
        $logs = DB::table('audit_logs as a')
            ->leftJoin('users as u', 'u.id', '=', 'a.user_id')
            ->where('a.establishment_id', $establishment)
            ->orderByDesc('a.id')
            ->limit(40)
            ->get(['a.id', 'a.action', 'a.subject_type', 'a.subject_id', 'a.meta', 'a.created_at', 'u.name as actor_name']);

        return response()->json($logs)->header('Cache-Control', 'private, no-store');
    }

    public function groupBenchmark(Request $request)
    {
        $establishments = DB::table('establishments as e')
            ->join('establishment_members as m', 'm.establishment_id', '=', 'e.id')
            ->where('m.user_id', $request->user()->id)
            ->where('e.active', true)
            ->get(['e.id', 'e.name', 'm.role']);

        $result = $establishments->map(function ($est) {
            $qIds = DB::table('questionnaires')->where('establishment_id', $est->id)->pluck('id');
            $total = DB::table('submissions as s')
                ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
                ->whereIn('v.questionnaire_id', $qIds)
                ->count();
            $criticalPending = DB::table('submissions as s')
                ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
                ->whereIn('v.questionnaire_id', $qIds)
                ->where('s.is_critical', true)
                ->where('s.status', '!=', 'resolved')
                ->count();
            $positive = DB::table('submissions as s')
                ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
                ->whereIn('v.questionnaire_id', $qIds)
                ->where('s.sentiment', 'positive')
                ->count();

            return [
                'id' => $est->id,
                'name' => $est->name,
                'role' => $est->role,
                'total_submissions' => $total,
                'critical_pending' => $criticalPending,
                'positive_rate' => $total > 0 ? (int) round(($positive / $total) * 100) : null,
            ];
        });

        return response()->json($result)->header('Cache-Control', 'private, no-store');
    }

    /* =========================================================================
       6. PUBLIC EMBEDDED VERIFIED REVIEWS WALL (IFRAME)
    ========================================================================= */
    public function embed(int $establishment)
    {
        $est = DB::table('establishments')->where('id', $establishment)->where('active', true)->firstOrFail();
        $settings = json_decode($est->settings ?? '{}', true) ?: [];

        $rows = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->where('q.establishment_id', $establishment)
            ->where('s.is_featured', true)
            ->orderByDesc('s.id')
            ->limit(12)
            ->get(['s.id', 's.submitted_at', 's.answers', 's.comments', 's.contact', 's.tags', 's.sentiment', 'v.definition', 'q.title as questionnaire']);

        $reviews = $rows->map(fn ($r) => $this->formatPublicReview($r));

        return view('embed', [
            'establishment' => $est,
            'settings' => $settings,
            'reviews' => $reviews,
        ]);
    }

    private function formatPublicReview(object $row): array
    {
        $def = json_decode($row->definition ?? '[]', true) ?: [];
        $ans = json_decode($row->answers ?? '{}', true) ?: [];
        $comments = $row->comments ? (json_decode($row->comments, true) ?: []) : [];
        $contact = $row->contact ? (json_decode($row->contact, true) ?: null) : null;

        $rating = null;
        $text = current(array_filter($comments)) ?: null;
        foreach ($def as $q) {
            $val = $ans[$q['id']] ?? null;
            if ($rating === null && is_int($val)) {
                if (isset($q['icons']) || isset($q['stars']) || ($q['editorType'] ?? null) === 'stars') {
                    $rating = $val;
                } elseif ($q['type'] === 'single' && ($q['choices'] ?? []) === range(1, 10)) {
                    $rating = (int) round($val / 2);
                }
            }
            if ($text === null && $q['type'] === 'text' && is_string($val) && trim($val) !== '') {
                $text = $val;
            }
        }

        $author = 'Client vérifié';
        if ($contact && ! empty($contact['first_name'])) {
            $last = ! empty($contact['last_name']) ? ' ' . mb_strtoupper(mb_substr($contact['last_name'], 0, 1)) . '.' : '';
            $author = trim($contact['first_name'] . $last);
        }

        return [
            'id' => $row->id,
            'author' => $author,
            'rating' => $rating ?? 5,
            'text' => $text ?? 'Excellente expérience !',
            'date' => substr((string) $row->submitted_at, 0, 10),
            'tags' => $row->tags ? (json_decode($row->tags, true) ?: []) : [],
        ];
    }

    private function findSubmissionEstablishment(int $submission): object
    {
        return DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->where('s.id', $submission)
            ->select('s.id', 'q.establishment_id')
            ->firstOrFail();
    }

    private function authorizeMembership(Request $request, int $establishment, bool $write): void
    {
        $role = DB::table('establishment_members as m')
            ->join('establishments as e', 'e.id', '=', 'm.establishment_id')
            ->where('e.id', $establishment)
            ->where('e.active', true)
            ->where('m.user_id', $request->user()->id)
            ->value('m.role');

        abort_unless($role !== null, 404);
        if ($write) {
            abort_unless(in_array($role, ['owner', 'manager'], true), 403);
        }
    }
}
