<?php

namespace App\Http\Controllers;

use Illuminate\Http\Request;
use Illuminate\Support\Facades\Auth;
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

        return response()->json([
            'csrfToken' => csrf_token(),
            'establishments' => $establishments,
            'devmecaAdmin' => (bool) $request->user()->devmeca_admin,
            'questionnaires' => DB::table('questionnaires')->whereIn('establishment_id', $establishments->pluck('id'))
                ->orderByDesc('id')->get(['id', 'establishment_id', 'title', 'draft_title', 'status', 'public_token']),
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
            'questions.*' => ['array:id,title,type,optional,choices,description,allow_comment'],
            'questions.*.id' => ['required', 'uuid', 'distinct'],
            'questions.*.title' => ['required', 'string', 'max:200'],
            'questions.*.type' => ['required', Rule::in(['emoji', 'stars', 'boolean', 'multiple', 'rating', 'text'])],
            'questions.*.optional' => ['required', 'boolean'],
            'questions.*.description' => ['nullable', 'string', 'max:500'],
            'questions.*.allow_comment' => ['nullable', 'boolean'],
            'questions.*.choices' => ['required_if:questions.*.type,multiple', 'array', 'list', 'min:2', 'max:15'],
            'questions.*.choices.*' => ['required', 'string', 'max:120'],
        ]);

        $templates = json_decode(file_get_contents(resource_path('js/demo-questions.json')), true, flags: JSON_THROW_ON_ERROR);
        $templates = array_combine(['emoji', 'boolean', 'multiple', 'rating', 'text'], $templates);
        $definition = array_map(function ($question) use ($templates) {
            $type = $question['type'];
            $base = $type === 'stars' ? $templates['emoji'] : $templates[$type];
            $output = array_replace($base, array_intersect_key($question, array_flip(['id', 'title', 'optional', 'description', 'allow_comment'])));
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
        $filters = $request->validate(['from' => ['nullable', 'date_format:Y-m-d'], 'to' => ['nullable', 'date_format:Y-m-d', Rule::when($request->filled('from'), 'after_or_equal:from')]]);
        $query = DB::table('submissions as s')->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->where('v.questionnaire_id', $item->id)
            ->when($filters['from'] ?? null, fn ($q, $day) => $q->where('s.submitted_at', '>=', \Illuminate\Support\Carbon::parse($day, $timezone)->utc()))
            ->when($filters['to'] ?? null, fn ($q, $day) => $q->where('s.submitted_at', '<', \Illuminate\Support\Carbon::parse($day, $timezone)->addDay()->utc()))
            ->orderByDesc('s.id')->select('s.id', 's.submitted_at', 's.answers', 's.comments', 's.contact', 'v.version', 'v.definition');

        if ($request->boolean('csv')) {
            return response()->streamDownload(function () use ($query) {
                $stream = fopen('php://output', 'w');
                fputcsv($stream, ['Date UTC', 'Version', 'Question', 'Réponse'], ',', '"', '');
                foreach ($query->lazy(250) as $row) {
                    foreach ($this->formatAnswers($row) as $answer) {
                        fputcsv($stream, array_map($this->csvCell(...), [$row->submitted_at, (string) $row->version, $answer['question'], $answer['answer']]), ',', '"', '');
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
            'answers' => $this->formatAnswers($row),
            'contact' => $row->contact ? json_decode($row->contact, true, flags: JSON_THROW_ON_ERROR) : null,
        ]);

        return response()->json($page->toArray() + ['metrics' => $metrics, 'timezone' => $timezone])->header('Cache-Control', 'private, no-store');
    }

    public function stats(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);
        $questionnaires = DB::table('questionnaires')->where('establishment_id', $establishment)->get(['id', 'status']);
        $qIds = $questionnaires->pluck('id');

        $rows = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->whereIn('v.questionnaire_id', $qIds)
            ->orderByDesc('s.id')
            ->select('s.id', 's.submitted_at', 's.answers', 's.comments', 's.contact', 'v.definition', 'q.title as questionnaire_title')
            ->limit(500)
            ->get();

        $sum5 = 0; $count5 = 0;
        $sum10 = 0; $count10 = 0;
        $recYes = 0; $recTotal = 0;
        $recentComments = [];

        foreach ($rows as $row) {
            $def = json_decode($row->definition, true, flags: JSON_THROW_ON_ERROR);
            $ans = json_decode($row->answers, true, flags: JSON_THROW_ON_ERROR);
            $comments = $row->comments ? json_decode($row->comments, true, flags: JSON_THROW_ON_ERROR) : [];
            $contact = $row->contact ? json_decode($row->contact, true, flags: JSON_THROW_ON_ERROR) : null;

            foreach ($def as $q) {
                $val = $ans[$q['id']] ?? null;
                if ((isset($q['icons']) || isset($q['stars']) || ($q['editorType'] ?? null) === 'stars') && is_int($val)) {
                    $sum5 += $val; $count5++;
                } elseif ($q['type'] === 'single' && ($q['choices'] ?? []) === range(1, 10) && is_int($val)) {
                    $sum10 += $val; $count10++;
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

        return response()->json([
            'total_submissions' => DB::table('submissions as s')
                ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
                ->whereIn('v.questionnaire_id', $qIds)->count(),
            'active_questionnaires' => $questionnaires->where('status', 'published')->count(),
            'avg_5' => $count5 > 0 ? round($sum5 / $count5, 2) : null,
            'avg_10' => $count10 > 0 ? round($sum10 / $count10, 1) : null,
            'recommend_rate' => $recTotal > 0 ? (int) round(($recYes / $recTotal) * 100) : null,
            'recent_comments' => $recentComments,
        ])->header('Cache-Control', 'private, no-store');
    }

    public function clients(Request $request, int $establishment)
    {
        $this->authorizeMembership($request, $establishment, write: false);
        $page = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->where('q.establishment_id', $establishment)
            ->whereNotNull('s.contact')
            ->orderByDesc('s.id')
            ->select('s.id', 's.submitted_at', 's.contact', 'q.title as questionnaire_title')
            ->paginate(25)
            ->through(fn ($row) => [
                'id' => $row->id,
                'submitted_at' => $row->submitted_at,
                'questionnaire' => $row->questionnaire_title,
                'contact' => json_decode($row->contact, true, flags: JSON_THROW_ON_ERROR),
            ]);

        return response()->json($page)->header('Cache-Control', 'private, no-store');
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
