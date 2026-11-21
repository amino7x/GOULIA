export function syncCsrfToken(token) {
    const meta = document.querySelector('meta[name="csrf-token"]');
    if (meta && token) meta.setAttribute('content', token);
}

export async function api(path, body, methodOverride = null) {
    const token = document.querySelector('meta[name="csrf-token"]')?.content ?? '';
    const method = methodOverride ?? (body !== undefined ? 'POST' : 'GET');
    const res = await fetch('/espace/donnees' + path, {
        method,
        headers: {
            Accept: 'application/json',
            'X-Requested-With': 'XMLHttpRequest',
            ...(body !== undefined || method === 'DELETE' ? { 'Content-Type': 'application/json', 'X-CSRF-TOKEN': token } : {}),
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    if (res.status === 204) return null;
    const data = await res.json().catch(() => null);
    if (data?.csrf_token || data?.csrfToken) syncCsrfToken(data.csrf_token ?? data.csrfToken);
    if (!res.ok) {
        const msg = data?.errors ? Object.values(data.errors).flat()[0] : data?.message;
        const err = new Error(msg || 'Action impossible.');
        err.status = res.status;
        throw err;
    }
    return data;
}

export async function uploadLogoFile(establishmentId, file) {
    const token = document.querySelector('meta[name="csrf-token"]')?.content ?? '';
    const form = new FormData();
    form.append('logo', file);
    const res = await fetch(`/espace/donnees/etablissements/${establishmentId}/logo`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'X-CSRF-TOKEN': token, 'X-Requested-With': 'XMLHttpRequest' },
        body: form,
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) {
        const msg = data?.errors ? Object.values(data.errors).flat()[0] : data?.message;
        throw new Error(msg || 'Échec du téléchargement du logo.');
    }
    return data;
}
