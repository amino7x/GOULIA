<?php

use App\Http\Controllers\EstablishmentController;
use App\Http\Controllers\PublicQuestionnaireController;
use App\Http\Controllers\WorkspaceController;
use Illuminate\Support\Facades\Route;

Route::view('/', 'survey');

Route::get('/q/{token}', [PublicQuestionnaireController::class, 'show'])
    ->where('token', '[a-f0-9]{64}')->name('questionnaire.show');

Route::post('/q/{token}', [PublicQuestionnaireController::class, 'submit'])
    ->where('token', '[a-f0-9]{64}')->middleware('throttle:20,1')->name('questionnaire.submit');

Route::get('/espace', [WorkspaceController::class, 'page'])->name('login');
Route::prefix('/espace/donnees')->controller(WorkspaceController::class)->group(function () {
    Route::post('/connexion', 'login')->middleware(['guest', 'throttle:8,1']);
    Route::middleware('auth')->group(function () {
        Route::post('/deconnexion', 'logout');
        Route::get('/etablissements/{establishment}/parametres', [EstablishmentController::class, 'show'])->whereNumber('establishment');
        Route::post('/etablissements/{establishment}/parametres', [EstablishmentController::class, 'save'])->whereNumber('establishment');
        Route::post('/etablissements/{establishment}/logo', [EstablishmentController::class, 'uploadLogo'])->whereNumber('establishment');
        Route::post('/etablissements/{establishment}/membres', [EstablishmentController::class, 'member'])->whereNumber('establishment');
        Route::get('/etablissements/{establishment}/statistiques', 'stats')->whereNumber('establishment');
        Route::get('/etablissements/{establishment}/clients', 'clients')->whereNumber('establishment');
        Route::get('/etablissements/{establishment}/export', 'exportEstablishmentCsv')->whereNumber('establishment');
        Route::post('/reponses/{submission}/statut', 'updateSubmissionStatus')->whereNumber('submission');
        Route::post('/securite/mot-de-passe', [EstablishmentController::class, 'updatePassword']);
        Route::post('/securite/sessions', [EstablishmentController::class, 'revokeSessions']);
        Route::get('/devmeca', [EstablishmentController::class, 'platform']);
        Route::post('/devmeca/{establishment}', [EstablishmentController::class, 'platformStatus'])->whereNumber('establishment');
        Route::get('/', 'index');
        Route::post('/etablissements/{establishment}', 'create')->whereNumber('establishment');
        Route::get('/questionnaires/{questionnaire}', 'show')->whereNumber('questionnaire');
        Route::post('/questionnaires/{questionnaire}', 'save')->whereNumber('questionnaire');
        Route::post('/questionnaires/{questionnaire}/statut', 'status')->whereNumber('questionnaire');
        Route::post('/questionnaires/{questionnaire}/copie', 'duplicate')->whereNumber('questionnaire');
        Route::get('/questionnaires/{questionnaire}/apercu', 'preview')->whereNumber('questionnaire');
        Route::get('/questionnaires/{questionnaire}/reponses', 'responses')->whereNumber('questionnaire');
    });
});