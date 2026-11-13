<?php

namespace Tests\Feature;

use Tests\TestCase;

class WorkspaceAccessTest extends TestCase
{
    public function test_workspace_shell_is_available_for_sign_in(): void
    {
        $this->get('/espace')->assertOk()->assertViewIs('workspace');
    }

    public function test_guests_cannot_access_workspace_data_or_write(): void
    {
        $this->getJson('/espace/donnees')->assertUnauthorized();
        $this->getJson('/espace/donnees/questionnaires/1/reponses?csv=1')->assertUnauthorized();
        $this->postJson('/espace/donnees/questionnaires/1/statut', ['status' => 'published'])->assertUnauthorized();
    }
}
