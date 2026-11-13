<?php

namespace App\Http\Controllers;

use App\Models\User;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Storage;
use Illuminate\Validation\Rule;
use Illuminate\Validation\ValidationException;

class EstablishmentController extends Controller
{
    public function show(Request $request, int $establishment)
    {
        $record = $this->owned($request, $establishment);
        $settings = json_decode($record->settings ?? '{}', true, flags: JSON_THROW_ON_ERROR);
        if (! empty($settings['logo_path'])) {
            $settings['logo_url'] = '/storage/' . ltrim($settings['logo_path'], '/');
        }

        return response()->json([
            'name' => $record->name,
            'settings' => $settings,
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
            'name' => ['required', 'string', 'max:160'],
            'primary' => ['required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'secondary' => ['required', 'regex:/^#[0-9a-fA-F]{6}$/'],
            'theme' => ['required', Rule::in(['light', 'dark'])],
            'timezone' => ['required', 'timezone'],
            'tagline' => ['nullable', 'string', 'max:120'],
            'collect_contact' => ['nullable', 'boolean'],
        ]);

        $settings = array_merge($current, array_diff_key($data, ['name' => true]));
        $settings['collect_contact'] = (bool) ($data['collect_contact'] ?? $current['collect_contact'] ?? false);

        DB::table('establishments')->where('id', $establishment)->update([
            'name' => $data['name'],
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
            throw ValidationException::withMessages(['email' => 'Ce compte doit être créé par Devmeca avant son ajout.']);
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

    private function owned(Request $request, int $id): object
    {
        return DB::table('establishments')->join('establishment_members as m', 'm.establishment_id', '=', 'establishments.id')
            ->where('establishments.id', $id)->where('establishments.active', true)
            ->where('m.user_id', $request->user()->id)->where('m.role', 'owner')
            ->select('establishments.*')->firstOrFail();
    }
}
