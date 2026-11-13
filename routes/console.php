<?php

use Illuminate\Support\Facades\Artisan;
use Illuminate\Support\Facades\DB;

Artisan::command('goulia:demo', function () {
    $definition = file_get_contents(resource_path('js/demo-questions.json'));
    $token = DB::transaction(function () use ($definition) {
        $now = now();
        $establishment = DB::table('establishments')->insertGetId([
            'name' => 'Établissement de démonstration',
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        $token = bin2hex(random_bytes(32));
        $questionnaire = DB::table('questionnaires')->insertGetId([
            'establishment_id' => $establishment,
            'title' => 'Votre expérience',
            'status' => 'published',
            'public_token' => $token,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        DB::table('questionnaire_versions')->insert([
            'questionnaire_id' => $questionnaire,
            'version' => 1,
            'definition' => $definition,
            'created_at' => $now,
            'updated_at' => $now,
        ]);

        return $token;
    });
    $this->info(route('questionnaire.show', $token));
})->purpose('Publier un nouveau questionnaire de démonstration');


Artisan::command('goulia:etablissement {name} {email}', function () {
    $data = validator([
        'name' => $this->argument('name'),
        'email' => $this->argument('email'),
        'password' => $this->secret('Mot de passe initial du propriétaire'),
    ], [
        'name' => ['required', 'string', 'max:255'],
        'email' => ['required', 'email', 'max:255', 'unique:users,email'],
        'password' => ['required', 'string', 'min:12', 'max:72'],
    ])->validate();

    DB::transaction(function () use ($data) {
        $owner = \App\Models\User::create($data);
        $id = DB::table('establishments')->insertGetId([
            'name' => $data['name'],
            'created_at' => now(),
            'updated_at' => now(),
        ]);
        DB::table('establishment_members')->insert([
            'establishment_id' => $id,
            'user_id' => $owner->id,
            'role' => 'owner',
        ]);
    });

    $this->info(url('/espace'));
})->purpose('Créer un établissement et son compte propriétaire');
Artisan::command('goulia:compte {name} {email} {--devmeca}', function () {
    $data = validator([
        'name' => $this->argument('name'),
        'email' => $this->argument('email'),
        'password' => $this->secret('Mot de passe initial'),
    ], [
        'name' => ['required', 'string', 'max:255'],
        'email' => ['required', 'email', 'max:255', 'unique:users,email'],
        'password' => ['required', 'string', 'min:12', 'max:72'],
    ])->validate();

    $user = new \App\Models\User($data);
    $user->devmeca_admin = (bool) $this->option('devmeca');
    $user->save();

    $this->info('Compte créé.');
})->purpose('Créer un compte membre ou administrateur Devmeca');
