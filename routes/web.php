<?php

use App\Http\Controllers\EstablishmentController;
use App\Http\Controllers\PublicQuestionnaireController;
use App\Http\Controllers\V2FeatureController;
use App\Http\Controllers\WorkspaceController;
use Illuminate\Support\Facades\Route;

Route::view('/', 'survey');
Route::get('/embed/{establishment}', [V2FeatureController::class, 'embed'])->whereNumber('establishment')->name('establishment.embed');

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
        Route::post('/reponses/{submission}/assigner', [V2FeatureController::class, 'assignSubmission'])->whereNumber('submission');
        Route::post('/reponses/{submission}/featured', [V2FeatureController::class, 'toggleFeatured'])->whereNumber('submission');
        Route::post('/clients/{submission}/anonymiser', [V2FeatureController::class, 'anonymizeClient'])->whereNumber('submission');
        Route::get('/etablissements/{establishment}/sources', [V2FeatureController::class, 'listSources'])->whereNumber('establishment');
        Route::post('/etablissements/{establishment}/sources', [V2FeatureController::class, 'createSource'])->whereNumber('establishment');
        Route::delete('/etablissements/{establishment}/sources/{source}', [V2FeatureController::class, 'deleteSource'])->whereNumber(['establishment', 'source']);
        Route::get('/etablissements/{establishment}/recompenses', [V2FeatureController::class, 'listRewards'])->whereNumber('establishment');
        Route::post('/etablissements/{establishment}/recompenses', [V2FeatureController::class, 'saveReward'])->whereNumber('establishment');
        Route::delete('/etablissements/{establishment}/recompenses/{reward}', [V2FeatureController::class, 'deleteReward'])->whereNumber(['establishment', 'reward']);
        Route::post('/etablissements/{establishment}/coupons/valider', [V2FeatureController::class, 'redeemCoupon'])->whereNumber('establishment');
        Route::get('/etablissements/{establishment}/modeles-reponses', [V2FeatureController::class, 'listTemplates'])->whereNumber('establishment');
        Route::post('/etablissements/{establishment}/modeles-reponses', [V2FeatureController::class, 'saveTemplate'])->whereNumber('establishment');
        Route::delete('/etablissements/{establishment}/modeles-reponses/{template}', [V2FeatureController::class, 'deleteTemplate'])->whereNumber(['establishment', 'template']);
        Route::get('/etablissements/{establishment}/featured', [V2FeatureController::class, 'listFeatured'])->whereNumber('establishment');
        Route::get('/etablissements/{establishment}/campagnes', [V2FeatureController::class, 'listCampaigns'])->whereNumber('establishment');
        Route::post('/etablissements/{establishment}/campagnes', [V2FeatureController::class, 'createCampaign'])->whereNumber('establishment');
        Route::delete('/etablissements/{establishment}/campagnes/{campaign}', [V2FeatureController::class, 'deleteCampaign'])->whereNumber(['establishment', 'campaign']);
        Route::get('/etablissements/{establishment}/audit-logs', [V2FeatureController::class, 'listAuditLogs'])->whereNumber('establishment');
        Route::get('/groupe/benchmark', [V2FeatureController::class, 'groupBenchmark']);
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