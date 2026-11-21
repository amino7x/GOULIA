<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\DB;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class WorkspaceController extends Controller
{
    public function page()
    {
        return response()->view('workspace')->header('Cache-Control', 'private, no-store');
    }

    public function login(Request $request)
    {
        $credentials = $request->validate(['email' => ['required', 'email'], 'password' => ['required', 'string']]);
        if (! Auth::attempt($credentials)) {
            throw ValidationException::withMessages(['email' => 'Identifiants incorrects.']);
        }

        $request->session()->regenerate();

        return response()->json(['csrf_token' => csrf_token()]);
    }

    public function logout(Request $request)
    {
        Auth::logout();
        $request->session()->invalidate();
        $request->session()->regenerateToken();

        return response()->json(['csrf_token' => csrf_token()]);
    }

    public function index(Request $request)
    {
        $establishments = DB::table('establishments')->join('establishment_members as m', 'm.establishment_id', '=', 'establishments.id')
            ->where('m.user_id', $request->user()->id)->where('establishments.active', true)
            ->get(['establishments.id', 'establishments.name', 'establishments.settings', 'm.role'])
            ->map(function ($est) {
                $settings = json_decode($est->settings ?? '{}', true, flags: JSON_THROW_ON_ERROR);
                if (! empty($settings['logo_path'])) {
                    $settings['logo_url'] = '/storage/' . ltrim($settings['logo_path'], '/');
                }
                $est->settings = $settings;
                return $est;
            });

        $questionnaires = DB::table('questionnaires')->whereIn('establishment_id', $establishments->pluck('id'))
            ->orderByDesc('id')->get(['id', 'establishment_id', 'title', 'draft_title', 'status', 'public_token']);

        $counts = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->whereIn('v.questionnaire_id', $questionnaires->pluck('id'))
            ->groupBy('v.questionnaire_id')
            ->pluck(DB::raw('count(*)'), 'v.questionnaire_id');

        $questionnaires = $questionnaires->map(function ($q) use ($counts) {
            $q->responses_count = (int) ($counts[$q->id] ?? 0);
            return $q;
        });

        return response()->json([
            'csrfToken' => csrf_token(),
            'user' => [
                'id' => $request->user()->id,
                'name' => $request->user()->name,
                'email' => $request->user()->email,
            ],
            'establishments' => $establishments,
            'devmecaAdmin' => (bool) $request->user()->devmeca_admin,
            'questionnaires' => $questionnaires,
        ])->header('Cache-Control', 'private, no-store');
    }

    public function create(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: true);
        $data = $request->validate(['title' => ['required', 'string', 'max:160']]);
        $id = DB::table('questionnaires')->insertGetId([
            'establishment_id' => $establishment,
            'title' => $data['title'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return response()->json(['id' => $id], 201);
    }

    public function show(Request $request, int $questionnaire)
    {
        $item = $this->questionnaire($request, $questionnaire);
        $version = DB::table('questionnaire_versions')->where('questionnaire_id', $item->id)->latest('version')->first();
        $item->questions = json_decode($item->draft_definition ?? $version?->definition ?? '[]', true, flags: JSON_THROW_ON_ERROR);
        unset($item->draft_definition);

        return response()->json($item)->header('Cache-Control', 'private, no-store');
    }

    public function duplicate(Request $request, int $questionnaire)
    {
        $item = $this->questionnaire($request, $questionnaire, write: true);
        $definition = $item->draft_definition ?? DB::table('questionnaire_versions')
            ->where('questionnaire_id', $item->id)->latest('version')->value('definition');
        $title = mb_substr($item->draft_title ?? $item->title, 0, 152).' (copie)';
        $id = DB::table('questionnaires')->insertGetId([
            'establishment_id' => $item->establishment_id,
            'title' => $title,
            'draft_title' => $definition ? $title : null,
            'draft_definition' => $definition,
            'created_at' => now(),
            'updated_at' => now(),
        ]);

        return response()->json(['id' => $id], 201);
    }

    public function preview(Request $request, int $questionnaire)
    {
        $item = $this->questionnaire($request, $questionnaire);
        $definition = $item->draft_definition ?? DB::table('questionnaire_versions')
            ->where('questionnaire_id', $item->id)->latest('version')->value('definition');
        abort_if(! $definition, 404);
        $establishment = DB::table('establishments')->where('id', $item->establishment_id)->firstOrFail();
        $settings = json_decode($establishment->settings ?? '{}', true, flags: JSON_THROW_ON_ERROR);
        if (! empty($settings['logo_path'])) {
            $settings['logo_url'] = '/storage/' . ltrim($settings['logo_path'], '/');
        }

        return response()->view('survey', ['survey' => [
            'title' => $item->draft_title ?? $item->title,
            'establishment' => $establishment->name,
            'settings' => $settings,
            'questions' => json_decode($definition, true, flags: JSON_THROW_ON_ERROR),
        ]])->header('Cache-Control', 'private, no-store');
    }

    public function save(Request $request, int $questionnaire)
    {
        $item = $this->questionnaire($request, $questionnaire, write: true);
        $data = $request->validate([
            'title' => ['required', 'string', 'max:160'],
            'questions' => ['required', 'array', 'list', 'min:1', 'max:50'],
            'questions.*' => ['array:id,title,type,optional,choices,description,allow_comment,condition,translations'],
            'questions.*.id' => ['required', 'uuid', 'distinct'],
            'questions.*.title' => ['required', 'string', 'max:200'],
            'questions.*.type' => ['required', Rule::in(['emoji', 'stars', 'boolean', 'multiple', 'rating', 'text'])],
            'questions.*.optional' => ['required', 'boolean'],
            'questions.*.description' => ['nullable', 'string', 'max:500'],
            'questions.*.allow_comment' => ['nullable', 'boolean'],
            'questions.*.condition' => ['nullable', 'array'],
            'questions.*.translations' => ['nullable', 'array'],
            'questions.*.choices' => ['required_if:questions.*.type,multiple', 'array', 'list', 'min:2', 'max:15'],
            'questions.*.choices.*' => ['required', 'string', 'max:120'],
        ]);

        $templates = json_decode(file_get_contents(resource_path('js/demo-questions.json')), true, flags: JSON_THROW_ON_ERROR);
        $templates = array_combine(['emoji', 'boolean', 'multiple', 'rating', 'text'], $templates);
        $definition = array_map(function ($question) use ($templates) {
            $type = $question['type'];
            $base = $type === 'stars' ? $templates['emoji'] : $templates[$type];
            $output = array_replace($base, array_intersect_key($question, array_flip(['id', 'title', 'optional', 'description', 'allow_comment', 'condition', 'translations'])));
            $output['editorType'] = $type;
            if ($type === 'stars') {
                unset($output['icons']);
                $output['stars'] = true;
                $output['choices'] = ['Très mauvais', 'Mauvais', 'Neutre', 'Bon', 'Excellent'];
                $output['values'] = [1, 2, 3, 4, 5];
            } elseif ($type === 'multiple') {
                $output['choices'] = $question['choices'];
                $output['values'] = array_map(fn ($index) => 'option-'.($index + 1), array_keys($question['choices']));
            }

            return $output;
        }, $data['questions']);

        DB::table('questionnaires')->where('id', $item->id)->update([
            'draft_title' => $data['title'],
            'draft_definition' => json_encode($definition, JSON_THROW_ON_ERROR),
            'updated_at' => now(),
        ]);

        return response()->noContent();
    }

    public function status(Request $request, int $questionnaire)
    {
        $item = $this->questionnaire($request, $questionnaire, write: true);
        $data = $request->validate(['status' => ['required', Rule::in(['published', 'suspended', 'archived'])]]);
        DB::transaction(function () use ($item, $data) {
            $current = DB::table('questionnaires')->where('id', $item->id)->lockForUpdate()->firstOrFail();
            $changes = ['status' => $data['status'], 'updated_at' => now()];

            if ($data['status'] === 'published') {
                $lastVersion = DB::table('questionnaire_versions')->where('questionnaire_id', $item->id)->max('version');
                abort_if(! $current->draft_definition && ! $lastVersion, 422, 'Enregistrez un brouillon avec au moins une question.');
                if ($current->draft_definition) {
                    DB::table('questionnaire_versions')->insert([
                        'questionnaire_id' => $item->id,
                        'version' => $lastVersion + 1,
                        'definition' => $current->draft_definition,
                        'created_at' => now(),
                        'updated_at' => now(),
                    ]);
                    $changes += ['title' => $current->draft_title, 'draft_title' => null, 'draft_definition' => null];
                }
                $changes['public_token'] = $current->public_token ?? bin2hex(random_bytes(32));
            }

            DB::table('questionnaires')->where('id', $item->id)->update($changes);
        });

        return response()->noContent();
    }

    public function responses(Request $request, int $questionnaire)
    {
        $item = $this->questionnaire($request, $questionnaire);
        $settings = DB::table('establishments')->where('id', $item->establishment_id)->value('settings');
        $timezone = json_decode($settings ?? '{}', true, flags: JSON_THROW_ON_ERROR)['timezone'] ?? 'UTC';
        $filters = $request->validate([
            'from' => ['nullable', 'date_format:Y-m-d'],
            'to' => ['nullable', 'date_format:Y-m-d', Rule::when($request->filled('from'), 'after_or_equal:from')],
            'filter' => ['nullable', Rule::in(['all', 'critical', 'comments', 'contact', 'featured'])],
            'status' => ['nullable', Rule::in(['all', 'new', 'contacted', 'resolved'])],
            'search' => ['nullable', 'string', 'max:100'],
        ]);

        $query = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->leftJoin('users as assignee', 'assignee.id', '=', 's.assigned_to')
            ->where('v.questionnaire_id', $item->id)
            ->when($filters['from'] ?? null, fn ($q, $day) => $q->where('s.submitted_at', '>=', \Illuminate\Support\Carbon::parse($day, $timezone)->utc()))
            ->when($filters['to'] ?? null, fn ($q, $day) => $q->where('s.submitted_at', '<', \Illuminate\Support\Carbon::parse($day, $timezone)->addDay()->utc()))
            ->when(($filters['filter'] ?? null) === 'critical', fn ($q) => $q->where('s.is_critical', true))
            ->when(($filters['filter'] ?? null) === 'comments', fn ($q) => $q->whereNotNull('s.comments'))
            ->when(($filters['filter'] ?? null) === 'contact', fn ($q) => $q->whereNotNull('s.contact'))
            ->when(($filters['filter'] ?? null) === 'featured', fn ($q) => $q->where('s.is_featured', true))
            ->when(($filters['status'] ?? null) && $filters['status'] !== 'all', fn ($q) => $q->where('s.status', $filters['status']))
            ->when($filters['search'] ?? null, function ($q, $term) {
                $needle = '%' . strtolower($term) . '%';
                $q->where(function ($sub) use ($needle) {
                    $sub->whereRaw('LOWER(s.comments) LIKE ?', [$needle])
                        ->orWhereRaw('LOWER(s.contact) LIKE ?', [$needle])
                        ->orWhereRaw('LOWER(s.answers) LIKE ?', [$needle])
                        ->orWhereRaw('LOWER(s.source_tag) LIKE ?', [$needle]);
                });
            })
            ->orderByDesc('s.id')
            ->select(
                's.id', 's.submitted_at', 's.answers', 's.comments', 's.contact', 's.status',
                's.is_critical', 's.is_featured', 's.manager_notes', 's.assigned_to', 's.sla_due_at',
                's.resolved_at', 's.sentiment', 's.tags', 's.source_tag', 's.locale',
                'assignee.name as assigned_name', 'v.version', 'v.definition'
            );

        if ($request->boolean('csv')) {
            return response()->streamDownload(function () use ($query) {
                $stream = fopen('php://output', 'w');
                fputcsv($stream, ['Date UTC', 'Version', 'Statut', 'Alerte Critique', 'Contact Nom', 'Contact Prénom', 'Téléphone', 'Email', 'Question', 'Réponse', 'Commentaire'], ',', '"', '');
                foreach ($query->lazy(250) as $row) {
                    $contact = $row->contact ? json_decode($row->contact, true, flags: JSON_THROW_ON_ERROR) : [];
                    $comments = $row->comments ? json_decode($row->comments, true, flags: JSON_THROW_ON_ERROR) : [];
                    foreach ($this->formatAnswers($row) as $answer) {
                        fputcsv($stream, array_map($this->csvCell(...), [
                            $row->submitted_at,
                            (string) $row->version,
                            $row->status ?? 'new',
                            $row->is_critical ? 'OUI' : 'NON',
                            $contact['last_name'] ?? '',
                            $contact['first_name'] ?? '',
                            $contact['phone'] ?? '',
                            $contact['email'] ?? '',
                            $answer['question'],
                            $answer['answer'],
                            $comments[$answer['id'] ?? ''] ?? '',
                        ]), ',', '"', '');
                    }
                }
                fclose($stream);
            }, 'goulia-reponses.csv', ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private, no-store']);
        }

        $metrics = [
            'emoji' => ['sum' => 0, 'count' => 0, 'satisfied' => 0, 'distribution' => array_fill(1, 5, 0)],
            'stars' => ['sum' => 0, 'count' => 0, 'satisfied' => 0, 'distribution' => array_fill(1, 5, 0)],
            'rating' => ['sum' => 0, 'count' => 0, 'distribution' => array_fill(1, 10, 0)],
        ];
        $scales = [];
        foreach ((clone $query)->reorder()->lazyById(250, 's.id', 'id') as $row) {
            $scales[$row->version] ??= $this->scales($row->definition);
            $answers = json_decode($row->answers, true, flags: JSON_THROW_ON_ERROR);
            foreach ($scales[$row->version] as $id => $type) {
                $value = $answers[$id] ?? null;
                if (! is_int($value)) {
                    continue;
                }
                $metrics[$type]['sum'] += $value;
                $metrics[$type]['count']++;
                $metrics[$type]['distribution'][$value]++;
                if (($type === 'emoji' || $type === 'stars') && $value >= 4) {
                    $metrics[$type]['satisfied']++;
                }
            }
        }

        $page = $query->paginate(25)->through(fn ($row) => [
            'id' => $row->id,
            'date' => $row->submitted_at,
            'version' => $row->version,
            'status' => $row->status ?? 'new',
            'is_critical' => (bool) ($row->is_critical ?? false),
            'is_featured' => (bool) ($row->is_featured ?? false),
            'assigned_to' => $row->assigned_to,
            'assigned_name' => $row->assigned_name,
            'sla_due_at' => $row->sla_due_at,
            'resolved_at' => $row->resolved_at,
            'sentiment' => $row->sentiment,
            'tags' => $row->tags ? (json_decode($row->tags, true) ?: []) : [],
            'source_tag' => $row->source_tag,
            'locale' => $row->locale ?? 'fr',
            'manager_notes' => $row->manager_notes ?? '',
            'answers' => $this->formatAnswers($row),
            'comments' => $row->comments ? json_decode($row->comments, true, flags: JSON_THROW_ON_ERROR) : [],
            'contact' => $row->contact ? json_decode($row->contact, true, flags: JSON_THROW_ON_ERROR) : null,
        ]);

        $members = DB::table('establishment_members as m')
            ->join('users as u', 'u.id', '=', 'm.user_id')
            ->where('m.establishment_id', $item->establishment_id)
            ->orderBy('u.name')
            ->get(['u.id', 'u.name', 'm.role']);

        return response()->json($page->toArray() + ['metrics' => $metrics, 'timezone' => $timezone, 'members' => $members])->header('Cache-Control', 'private, no-store');
    }

    public function stats(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);
        $period = in_array($request->query('period'), ['7d', '30d', '90d', 'year'], true)
            ? $request->query('period')
            : '30d';

        $data = Cache::remember("est_{$establishment}_stats_{$period}", 600, function () use ($establishment, $period) {
            $since = match ($period) {
                '7d' => now()->subDays(7)->startOfDay(),
                '90d' => now()->subDays(90)->startOfDay(),
                'year' => now()->startOfYear(),
                default => now()->subDays(30)->startOfDay(),
            };

            $questionnaires = DB::table('questionnaires')->where('establishment_id', $establishment)->get(['id', 'status']);
            $qIds = $questionnaires->pluck('id');

            $rows = DB::table('submissions as s')
                ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
                ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
                ->whereIn('v.questionnaire_id', $qIds)
                ->where('s.submitted_at', '>=', $since)
                ->orderByDesc('s.id')
                ->select('s.id', 's.submitted_at', 's.answers', 's.comments', 's.contact', 's.status', 's.is_critical', 'v.definition', 'q.id as questionnaire_id', 'q.title as questionnaire_title')
                ->limit(1000)
                ->get();

            $sum5 = 0; $count5 = 0;
            $sum10 = 0; $count10 = 0;
            $recYes = 0; $recTotal = 0;
            $recentComments = [];
            $starBuckets = [5 => 0, 4 => 0, 3 => 0, 2 => 0, 1 => 0];
            $daily = [];

            foreach ($rows as $row) {
                $def = json_decode($row->definition, true, flags: JSON_THROW_ON_ERROR);
                $ans = json_decode($row->answers, true, flags: JSON_THROW_ON_ERROR);
                $comments = $row->comments ? json_decode($row->comments, true, flags: JSON_THROW_ON_ERROR) : [];
                $contact = $row->contact ? json_decode($row->contact, true, flags: JSON_THROW_ON_ERROR) : null;
                $dayKey = substr((string) $row->submitted_at, 0, 10);
                if (! isset($daily[$dayKey])) {
                    $daily[$dayKey] = ['sum' => 0.0, 'n' => 0, 'count' => 0];
                }
                $daily[$dayKey]['count']++;

                foreach ($def as $q) {
                    $val = $ans[$q['id']] ?? null;
                    if ((isset($q['icons']) || isset($q['stars']) || ($q['editorType'] ?? null) === 'stars') && is_int($val)) {
                        $sum5 += $val; $count5++;
                        if ($val >= 1 && $val <= 5) {
                            $starBuckets[$val]++;
                        }
                        $daily[$dayKey]['sum'] += $val;
                        $daily[$dayKey]['n']++;
                    } elseif ($q['type'] === 'single' && ($q['choices'] ?? []) === range(1, 10) && is_int($val)) {
                        $sum10 += $val; $count10++;
                        $mapped5 = max(1, min(5, (int) ceil($val / 2)));
                        $starBuckets[$mapped5]++;
                        $daily[$dayKey]['sum'] += ($val / 2);
                        $daily[$dayKey]['n']++;
                    } elseif (($q['editorType'] ?? null) === 'boolean' || ($q['values'] ?? []) === ['yes', 'no']) {
                        if ($val === 'yes' || $val === 'no') {
                            $recTotal++;
                            if ($val === 'yes') $recYes++;
                        }
                    }
                    if ($q['type'] === 'text' && is_string($val) && trim($val) !== '' && count($recentComments) < 12) {
                        $recentComments[] = [
                            'id' => $row->id . '-' . $q['id'],
                            'date' => $row->submitted_at,
                            'questionnaire' => $row->questionnaire_title,
                            'question' => $q['title'],
                            'text' => $val,
                            'author' => $contact ? trim(($contact['first_name'] ?? '') . ' ' . ($contact['last_name'] ?? '')) : 'Anonyme',
                        ];
                    }
                    if (! empty($comments[$q['id']]) && count($recentComments) < 12) {
                        $recentComments[] = [
                            'id' => $row->id . '-c-' . $q['id'],
                            'date' => $row->submitted_at,
                            'questionnaire' => $row->questionnaire_title,
                            'question' => $q['title'],
                            'text' => $comments[$q['id']],
                            'author' => $contact ? trim(($contact['first_name'] ?? '') . ' ' . ($contact['last_name'] ?? '')) : 'Anonyme',
                        ];
                    }
                }
            }

            $pendingRows = DB::table('submissions as s')
                ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
                ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
                ->whereIn('v.questionnaire_id', $qIds)
                ->where('s.is_critical', true)
                ->where('s.status', '!=', 'resolved')
                ->orderByDesc('s.id')
                ->limit(6)
                ->get(['s.id', 's.submitted_at', 's.comments', 's.contact', 's.status', 'q.id as questionnaire_id', 'q.title as questionnaire_title']);

            $pendingCritical = $pendingRows->map(function ($row) {
                $comments = $row->comments ? json_decode($row->comments, true, flags: JSON_THROW_ON_ERROR) : [];
                $contact = $row->contact ? json_decode($row->contact, true, flags: JSON_THROW_ON_ERROR) : null;
                return [
                    'id' => $row->id,
                    'date' => $row->submitted_at,
                    'questionnaire_id' => $row->questionnaire_id,
                    'questionnaire' => $row->questionnaire_title,
                    'status' => $row->status ?? 'new',
                    'author' => $contact ? trim(($contact['first_name'] ?? '') . ' ' . ($contact['last_name'] ?? '')) : 'Anonyme',
                    'phone' => $contact['phone'] ?? null,
                    'email' => $contact['email'] ?? null,
                    'comment' => current(array_filter($comments)) ?: null,
                ];
            })->all();

            ksort($daily);
            $series = [];
            foreach (array_slice($daily, -12, 12, true) as $day => $bucket) {
                $dt = \Illuminate\Support\Carbon::parse($day);
                $series[] = [
                    'label' => $dt->format('d/m'),
                    'date' => $dt->format('d/m/Y'),
                    'avg' => $bucket['n'] > 0 ? round($bucket['sum'] / $bucket['n'], 2) : null,
                    'count' => $bucket['count'],
                ];
            }

            $totalRated = array_sum($starBuckets);
            $starColors = [5 => '#10b981', 4 => '#84cc16', 3 => '#f59e0b', 2 => '#f97316', 1 => '#ef4444'];
            $starBreakdown = [];
            foreach ([5, 4, 3, 2, 1] as $star) {
                $cnt = $starBuckets[$star];
                $starBreakdown[] = [
                    'star' => $star,
                    'count' => $cnt,
                    'pct' => $totalRated > 0 ? (int) round(($cnt / $totalRated) * 100) : 0,
                    'color' => $starColors[$star],
                ];
            }

            $totalSubmissions = DB::table('submissions as s')
                ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
                ->whereIn('v.questionnaire_id', $qIds)
                ->where('s.submitted_at', '>=', $since)
                ->count();

            $pendingCriticalCount = DB::table('submissions as s')
                ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
                ->whereIn('v.questionnaire_id', $qIds)
                ->where('s.is_critical', true)
                ->where('s.status', '!=', 'resolved')
                ->count();

            $themeStats = [];
            $sourceStats = [];
            $resolutionHours = [];

            $v2Rows = DB::table('submissions as s')
                ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
                ->whereIn('v.questionnaire_id', $qIds)
                ->where('s.submitted_at', '>=', $since)
                ->get(['s.tags', 's.sentiment', 's.source_tag', 's.submitted_at', 's.resolved_at']);

            foreach ($v2Rows as $vr) {
                $rTags = $vr->tags ? (json_decode($vr->tags, true) ?: []) : [];
                foreach ($rTags as $t) {
                    $themeStats[$t] ??= ['tag' => $t, 'count' => 0, 'positive' => 0];
                    $themeStats[$t]['count']++;
                    if ($vr->sentiment === 'positive') {
                        $themeStats[$t]['positive']++;
                    }
                }
                if ($vr->source_tag) {
                    $sourceStats[$vr->source_tag] ??= ['source' => $vr->source_tag, 'count' => 0, 'positive' => 0];
                    $sourceStats[$vr->source_tag]['count']++;
                    if ($vr->sentiment === 'positive') {
                        $sourceStats[$vr->source_tag]['positive']++;
                    }
                }
                if ($vr->resolved_at && $vr->submitted_at) {
                    $resolutionHours[] = max(0, \Illuminate\Support\Carbon::parse($vr->submitted_at)->diffInMinutes($vr->resolved_at) / 60);
                }
            }

            $themes = array_values(array_map(fn ($t) => [
                'tag' => $t['tag'],
                'count' => $t['count'],
                'positive_rate' => $t['count'] > 0 ? (int) round(($t['positive'] / $t['count']) * 100) : 0,
            ], $themeStats));
            usort($themes, fn ($a, $b) => $b['count'] <=> $a['count']);

            $topSources = array_values(array_map(fn ($s) => [
                'source' => $s['source'],
                'count' => $s['count'],
                'positive_rate' => $s['count'] > 0 ? (int) round(($s['positive'] / $s['count']) * 100) : 0,
            ], $sourceStats));
            usort($topSources, fn ($a, $b) => $b['count'] <=> $a['count']);

            $avgResolutionHours = count($resolutionHours) > 0
                ? round(array_sum($resolutionHours) / count($resolutionHours), 1)
                : null;

            return [
                'period' => $period,
                'total_submissions' => $totalSubmissions,
                'active_questionnaires' => $questionnaires->where('status', 'published')->count(),
                'avg_5' => $count5 > 0 ? round($sum5 / $count5, 2) : null,
                'avg_10' => $count10 > 0 ? round($sum10 / $count10, 1) : null,
                'recommend_rate' => $recTotal > 0 ? (int) round(($recYes / $recTotal) * 100) : null,
                'pending_critical_count' => $pendingCriticalCount,
                'pending_critical' => $pendingCritical,
                'recent_comments' => $recentComments,
                'series' => $series,
                'star_breakdown' => $starBreakdown,
                'themes' => array_slice($themes, 0, 8),
                'top_sources' => array_slice($topSources, 0, 6),
                'avg_resolution_hours' => $avgResolutionHours,
            ];
        });

        return response()->json($data)->header('Cache-Control', 'private, no-store');
    }

    public function clients(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);
        $search = $request->query('search');

        $page = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->where('q.establishment_id', $establishment)
            ->whereNotNull('s.contact')
            ->when($search, function ($query, $term) {
                $needle = '%' . strtolower($term) . '%';
                $query->where(function ($sub) use ($needle) {
                    $sub->whereRaw('LOWER(s.contact) LIKE ?', [$needle])
                        ->orWhereRaw('LOWER(q.title) LIKE ?', [$needle]);
                });
            })
            ->orderByDesc('s.id')
            ->select('s.id', 's.submitted_at', 's.contact', 's.status', 's.is_critical', 'q.title as questionnaire_title')
            ->paginate(25)
            ->through(fn ($row) => [
                'id' => $row->id,
                'submitted_at' => $row->submitted_at,
                'questionnaire' => $row->questionnaire_title,
                'status' => $row->status ?? 'new',
                'is_critical' => (bool) ($row->is_critical ?? false),
                'contact' => json_decode($row->contact, true, flags: JSON_THROW_ON_ERROR),
            ]);

        return response()->json($page)->header('Cache-Control', 'private, no-store');
    }

    public function updateSubmissionStatus(Request $request, int $submission)
    {
        $data = $request->validate([
            'status' => ['required', Rule::in(['new', 'contacted', 'resolved'])],
            'manager_notes' => ['nullable', 'string', 'max:1000'],
        ]);

        $sub = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->where('s.id', $submission)
            ->select('s.id', 'q.establishment_id')
            ->firstOrFail();

        $this->authorizeMembership($request, $sub->establishment_id, write: true);

        $update = [
            'status' => $data['status'],
            'resolved_at' => $data['status'] === 'resolved' ? now() : null,
        ];
        if (array_key_exists('manager_notes', $data)) {
            $update['manager_notes'] = $data['manager_notes'];
        }

        DB::table('submissions')->where('id', $submission)->update($update);
        \App\Services\AuditService::log($sub->establishment_id, $request->user()->id, 'submission.status', 'submission', $submission, ['status' => $data['status']]);
        self::forgetStatsCache($sub->establishment_id);

        return response()->json(['saved' => true, 'status' => $data['status']]);
    }

    public static function forgetStatsCache(int $establishmentId): void
    {
        Cache::forget("est_{$establishmentId}_stats");
        foreach (['7d', '30d', '90d', 'year'] as $period) {
            Cache::forget("est_{$establishmentId}_stats_{$period}");
        }
    }

    public function exportEstablishmentCsv(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);
        $qIds = DB::table('questionnaires')->where('establishment_id', $establishment)->pluck('id');

        $query = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->whereIn('v.questionnaire_id', $qIds)
            ->orderByDesc('s.id')
            ->select('s.id', 's.submitted_at', 's.status', 's.is_critical', 's.contact', 's.comments', 's.answers', 'q.title as questionnaire_title', 'v.version', 'v.definition');

        return response()->streamDownload(function () use ($query) {
            $stream = fopen('php://output', 'w');
            fputcsv($stream, ['ID', 'Date UTC', 'Questionnaire', 'Statut', 'Alerte Critique', 'Nom', 'Prénom', 'Téléphone', 'Email', 'Question', 'Réponse', 'Commentaire'], ',', '"', '');
            foreach ($query->lazy(250) as $row) {
                $contact = $row->contact ? json_decode($row->contact, true, flags: JSON_THROW_ON_ERROR) : [];
                $comments = $row->comments ? json_decode($row->comments, true, flags: JSON_THROW_ON_ERROR) : [];
                foreach ($this->formatAnswers($row) as $answer) {
                    fputcsv($stream, array_map($this->csvCell(...), [
                        (string) $row->id,
                        $row->submitted_at,
                        $row->questionnaire_title,
                        $row->status ?? 'new',
                        $row->is_critical ? 'OUI' : 'NON',
                        $contact['last_name'] ?? '',
                        $contact['first_name'] ?? '',
                        $contact['phone'] ?? '',
                        $contact['email'] ?? '',
                        $answer['question'],
                        $answer['answer'],
                        $comments[$answer['id'] ?? ''] ?? '',
                    ]), ',', '"', '');
                }
            }
            fclose($stream);
        }, "etablissement-{$establishment}-satisfaction.csv", ['Content-Type' => 'text/csv; charset=UTF-8', 'Cache-Control' => 'private, no-store']);
    }

    private function scales(string $definition): array
    {
        $scales = [];
        foreach (json_decode($definition, true, flags: JSON_THROW_ON_ERROR) as $question) {
            if (isset($question['icons'])) {
                $scales[$question['id']] = 'emoji';
            } elseif (isset($question['stars']) || ($question['editorType'] ?? null) === 'stars') {
                $scales[$question['id']] = 'stars';
            } elseif ($question['type'] === 'single' && ($question['choices'] ?? []) === range(1, 10)) {
                $scales[$question['id']] = 'rating';
            }
        }

        return $scales;
    }

    private function formatAnswers(object $row): array
    {
        $answers = json_decode($row->answers, true, flags: JSON_THROW_ON_ERROR);
        $comments = ! empty($row->comments) ? json_decode($row->comments, true, flags: JSON_THROW_ON_ERROR) : [];
        $result = [];
        foreach (json_decode($row->definition, true, flags: JSON_THROW_ON_ERROR) as $question) {
            if (! array_key_exists($question['id'], $answers)) {
                continue;
            }
            $choices = $question['choices'] ?? [];
            $labels = array_combine($question['values'] ?? $choices, $choices);
            $values = (array) $answers[$question['id']];
            $text = implode(', ', array_map(fn ($value) => $labels[$value] ?? $value, $values));
            if (! empty($comments[$question['id']])) {
                $text .= ' — « '.$comments[$question['id']].' »';
            }
            $result[] = ['question' => $question['title'], 'answer' => $text];
        }

        return $result;
    }

    private function csvCell(string $value): string
    {
        return preg_match('/^(?:[\x00-\x20]*[=+\-@]|[\t\r\n])/u', $value) ? "'".$value : $value;
    }

    private function questionnaire(Request $request, int $id, bool $write = false): object
    {
        $item = DB::table('questionnaires')->where('id', $id)->firstOrFail();
        $this->authorizeMembership($request, $item->establishment_id, $write);

        return $item;
    }

    private function authorizeMembership(Request $request, int $establishment, bool $write): void
    {
        $role = DB::table('establishment_members')->where('establishment_id', $establishment)
            ->whereExists(fn ($query) => $query->selectRaw('1')->from('establishments')
                ->whereColumn('establishments.id', 'establishment_members.establishment_id')->where('active', true))
            ->where('user_id', $request->user()->id)->value('role');
        abort_unless(in_array($role, $write ? ['owner', 'manager'] : ['owner', 'manager', 'viewer'], true), 404);
    }
}
