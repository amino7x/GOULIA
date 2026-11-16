<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Hash;
use Illuminate\Support\Facades\Storage;
use Illuminate\Support\Str;
use Illuminate\Validation\Rule;

class EstablishmentController extends Controller
{
    public function show(Request $request, int $establishment)
    {
        $record = $this->owned($request, $establishment);
        $settings = json_decode($record->settings ?? '{}', true, flags: JSON_THROW_ON_ERROR);
        if (! empty($settings['logo_path'])) {
            $settings['logo_url'] = '/storage/' . ltrim($settings['logo_path'], '/');
        }

        $responsesThisMonth = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->where('q.establishment_id', $establishment)
            ->where('s.submitted_at', '>=', now()->startOfMonth())
            ->count();

        $totalResponses = DB::table('submissions as s')
            ->join('questionnaire_versions as v', 'v.id', '=', 's.questionnaire_version_id')
            ->join('questionnaires as q', 'q.id', '=', 'v.questionnaire_id')
            ->where('q.establishment_id', $establishment)
            ->count();

        return response()->json([
            'name' => $record->name,
            'settings' => $settings,
            'usage' => [
                'responses_this_month' => $responsesThisMonth,
                'total_responses' => $totalResponses,
            ],
            'members' => DB::table('establishment_members as m')->join('users', 'users.id', '=', 'm.user_id')
                ->where('m.establishment_id', $establishment)->orderBy('users.name')
                ->get(['users.id', 'users.name', 'users.email', 'm.role']),
        ])->header('Cache-Control', 'private, no-store');
    }

    public function save(Request $request, int $establishment)
    {
        $record = $this->owned($request, $establishment);
        $current = json_decode($record->settings ?? '{}', true, flags: JSON_THROW_ON_ERROR);
        $data = $request->validate([
            'name' => ['sometimes', 'required', 'string', 'max:160'],
            'primary' => ['sometimes', 'required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'secondary' => ['sometimes', 'required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'theme' => ['sometimes', 'required', Rule::in(['light', 'dark'])],
            'timezone' => ['sometimes', 'required', 'timezone'],
            'tagline' => ['nullable', 'string', 'max:120'],
            'collect_contact' => ['nullable', 'boolean'],
            'contact_email' => ['nullable', 'email', 'max:160'],
            'phone' => ['nullable', 'string', 'max:40'],
            'address' => ['nullable', 'string', 'max:255'],
            'currency' => ['nullable', 'string', 'max:20'],
            'notifications' => ['nullable', 'array'],
            'notifications.alert_negative_enabled' => ['nullable', 'boolean'],
            'notifications.alert_threshold' => ['nullable', 'integer', 'min:1', 'max:4'],
            'notifications.alert_emails' => ['nullable', 'string', 'max:500'],
            'notifications.digest_frequency' => ['nullable', Rule::in(['none', 'daily', 'weekly'])],
            'notifications.sms_alerts_enabled' => ['nullable', 'boolean'],
            'notifications.sms_phone' => ['nullable', 'string', 'max:40'],
            'notifications.sound_enabled' => ['nullable', 'boolean'],
            'integrations' => ['nullable', 'array'],
            'integrations.google_redirect_enabled' => ['nullable', 'boolean'],
            'integrations.google_min_rating' => ['nullable', 'integer', 'min:3', 'max:5'],
            'integrations.google_place_id' => ['nullable', 'string', 'max:120'],
            'integrations.google_review_url' => ['nullable', 'url', 'max:500'],
            'integrations.webhook_enabled' => ['nullable', 'boolean'],
            'integrations.webhook_url' => ['nullable', 'url', 'max:500'],
            'integrations.api_key' => ['nullable', 'string', 'max:120'],
            'security_prefs' => ['nullable', 'array'],
            'security_prefs.two_factor_enabled' => ['nullable', 'boolean'],
            'security_prefs.session_timeout_minutes' => ['nullable', 'integer', 'min:15', 'max:1440'],
        ]);

        $patch = array_diff_key($data, ['name' => true]);
        foreach (['notifications', 'integrations', 'security_prefs'] as $nestedKey) {
            if (isset($patch[$nestedKey]) && is_array($patch[$nestedKey])) {
                $patch[$nestedKey] = array_merge($current[$nestedKey] ?? [], $patch[$nestedKey]);
            }
        }

        $settings = array_merge($current, $patch);
        if (array_key_exists('collect_contact', $data)) {
            $settings['collect_contact'] = (bool) $data['collect_contact'];
        }

        DB::table('establishments')->where('id', $establishment)->update([
            'name' => $data['name'] ?? $record->name,
            'settings' => json_encode($settings, JSON_THROW_ON_ERROR),
            'updated_at' => now(),
        ]);

        return response()->noContent();
    }

    public function uploadLogo(Request $request, int $establishment)
    {
        $record = $this->owned($request, $establishment);
        $request->validate([
            'logo' => ['required', 'file', 'mimes:png,jpg,jpeg,webp', 'max:2048'],
        ]);

        $current = json_decode($record->settings ?? '{}', true, flags: JSON_THROW_ON_ERROR);
        if (! empty($current['logo_path']) && Storage::disk('public')->exists($current['logo_path'])) {
            Storage::disk('public')->delete($current['logo_path']);
        }

        $path = Storage::disk('public')->putFile('logos', $request->file('logo'));
        $url = '/storage/' . ltrim($path, '/');
        $current['logo_path'] = $path;
        $current['logo_url'] = $url;

        DB::table('establishments')->where('id', $establishment)->update([
            'settings' => json_encode($current, JSON_THROW_ON_ERROR),
            'updated_at' => now(),
        ]);

        return response()->json(['logo_url' => $url]);
    }

    public function member(Request $request, int $establishment)
    {
        $this->owned($request, $establishment);
        $data = $request->validate([
            'email' => ['required', 'email', 'max:255'],
            'role' => ['required', Rule::in(['manager', 'viewer', 'remove'])],
        ]);
        $user = User::where('email', $data['email'])->first();
        if (! $user) {
            $user = User::create([
                'name' => Str::title(str_replace(['.', '_', '-'], ' ', explode('@', $data['email'])[0])),
                'email' => $data['email'],
                'password' => Hash::make(Str::random(24)),
            ]);
        }

        DB::transaction(function () use ($establishment, $user, $data) {
            DB::table('establishments')->where('id', $establishment)->lockForUpdate()->firstOrFail();
            $membership = DB::table('establishment_members')->where('establishment_id', $establishment)->where('user_id', $user->id);
            abort_if($membership->value('role') === 'owner', 422, 'Le propriétaire conserve son rôle.');
            if ($data['role'] === 'remove') {
                $membership->delete();
            } else {
                DB::table('establishment_members')->updateOrInsert(
                    ['establishment_id' => $establishment, 'user_id' => $user->id],
                    ['role' => $data['role']],
                );
            }
        });

        return response()->noContent();
    }

    public function platform(Request $request)
    {
        abort_unless($request->user()->devmeca_admin, 404);

        return response()->json(DB::table('establishments')->orderBy('name')->get(['id', 'name', 'active']))
            ->header('Cache-Control', 'private, no-store');
    }

    public function platformStatus(Request $request, int $establishment)
    {
        abort_unless($request->user()->devmeca_admin, 404);
        $data = $request->validate(['active' => ['required', 'boolean']]);
        DB::table('establishments')->where('id', $establishment)->firstOrFail();
        DB::table('establishments')->where('id', $establishment)->update(['active' => $data['active'], 'updated_at' => now()]);

        return response()->noContent();
    }

    public function updatePassword(Request $request)
    {
        $data = $request->validate([
            'current_password' => ['required', 'current_password'],
            'password' => ['required', 'string', 'min:8', 'confirmed'],
        ]);

        $request->user()->update([
            'password' => Hash::make($data['password']),
        ]);

        return response()->json(['updated' => true]);
    }

    public function revokeSessions(Request $request)
    {
        DB::table('sessions')
            ->where('user_id', $request->user()->id)
            ->where('id', '!=', $request->session()->getId())
            ->delete();

        return response()->json(['revoked' => true]);
    }

    private function owned(Request $request, int $id): object
    {
        return DB::table('establishments')->join('establishment_members as m', 'm.establishment_id', '=', 'establishments.id')
            ->where('establishments.id', $id)->where('establishments.active', true)
            ->where('m.user_id', $request->user()->id)->where('m.role', 'owner')
            ->select('establishments.*')->firstOrFail();
    }
}
