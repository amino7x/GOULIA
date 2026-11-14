import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './workspace.css';

const QUESTION_TYPES = {
    stars: { label: 'Étoiles', desc: 'Demandez une note de 1 à 5 étoiles', badge: 'Recommandé', icon: '⭐' },
    emoji: { label: 'Émojis', desc: 'Laissez vos clients exprimer leur humeur', badge: 'Fun', icon: '😊' },
    boolean: { label: 'Oui / Non', desc: 'Une réponse simple', badge: 'Rapide', icon: '👍' },
    multiple: { label: 'Choix multiple', desc: 'Plusieurs choix possibles', badge: 'Flexible', icon: '☑️' },
    text: { label: 'Texte libre', desc: 'Une réponse personnalisée', badge: 'Libre', icon: '💬' },
    rating: { label: 'Note sur 10', desc: 'Une note de 1 à 10', badge: 'Précis', icon: '🔟' },
};

const STATUS_LABELS = {
    draft: { label: 'Brouillon', cls: 'bg-amber-100 text-amber-800 border-amber-300' },
    published: { label: 'Publié', cls: 'bg-emerald-100 text-emerald-800 border-emerald-300' },
    suspended: { label: 'Suspendu', cls: 'bg-orange-100 text-orange-800 border-orange-300' },
    archived: { label: 'Archivé', cls: 'bg-gray-100 text-gray-600 border-gray-300' },
};

const TEMPLATES = {
    accueil: { title: "Comment évaluez-vous la qualité de l'accueil ?", type: 'stars' },
    service: { title: 'Dans quelle mesure êtes-vous satisfait de notre service ?', type: 'emoji' },
    recommandation: { title: 'Recommanderiez-vous notre établissement à vos proches ?', type: 'boolean' },
    aspects: { title: 'Quel aspect avez-vous le plus apprécié ?', type: 'multiple', choices: ['La qualité du service', 'La rapidité', "La gentillesse de l'équipe", 'La qualité des produits'] },
    amelioration: { title: 'Que pouvons-nous améliorer pour votre prochaine visite ?', type: 'text' },
};

function syncCsrfToken(token) {
    if (token) {
        document.querySelector('meta[name="csrf-token"]')?.setAttribute('content', token);
    }
}

async function api(path, body) {
    const response = await fetch('/espace/donnees' + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
            Accept: 'application/json',
            'Content-Type': 'application/json',
            'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]').content,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        const error = new Error(
            Object.values(detail.errors ?? {})[0]?.[0] ??
                (response.status === 419
                    ? 'Session expirée. Rechargez la page.'
                    : response.status === 500
                    ? 'Le service est indisponible.'
                    : detail.message ?? 'La demande a échoué.')
        );
        error.status = response.status;
        throw error;
    }
    const payload = response.status === 204 ? null : await response.json();
    if (payload?.csrf_token) syncCsrfToken(payload.csrf_token);
    if (payload?.csrfToken) syncCsrfToken(payload.csrfToken);
    return payload;
}

async function uploadLogoFile(establishmentId, file) {
    const formData = new FormData();
    formData.append('logo', file);
    const response = await fetch(`/espace/donnees/etablissements/${establishmentId}/logo`, {
        method: 'POST',
        headers: {
            Accept: 'application/json',
            'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]').content,
        },
        body: formData,
    });
    if (!response.ok) {
        const detail = await response.json().catch(() => ({}));
        throw new Error(Object.values(detail.errors ?? {})[0]?.[0] ?? detail.message ?? "Échec de l'envoi du logo.");
    }
    return response.json();
}

function editorQuestion(question) {
    const type =
        question.editorType ??
        (question.stars
            ? 'stars'
            : question.icons
            ? 'emoji'
            : question.type === 'single'
            ? question.choices?.length === 10
                ? 'rating'
                : 'boolean'
            : question.type);

    return {
        id: /^[a-f0-9-]{36}$/.test(question.id) ? question.id : crypto.randomUUID(),
        title: question.title ?? '',
        description: question.description ?? '',
        type,
        optional: question.optional ?? false,
        allow_comment: question.allow_comment ?? false,
        choices: type === 'multiple' ? (question.choices?.length ? question.choices : ['Option 1', 'Option 2']) : undefined,
    };
}

function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(v => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('');
}

function colorDistance(a, b) {
    return Math.sqrt((a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2);
}

function darkenRgb([r, g, b], factor = 0.32) {
    return [Math.round(r * factor), Math.round(g * factor), Math.round(b * factor)];
}

function analyzeImageElement(img) {
    const canvas = document.createElement('canvas');
    canvas.width = 96;
    canvas.height = 96;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, 96, 96);
    const data = ctx.getImageData(0, 0, 96, 96).data;

    const buckets = new Map();
    for (let i = 0; i < data.length; i += 4) {
        const r = data[i], g = data[i + 1], b = data[i + 2], a = data[i + 3];
        if (a < 140) continue;
        // Ignore pure white / near-white paper backgrounds and near-black noise
        const max = Math.max(r, g, b);
        const min = Math.min(r, g, b);
        if (max > 242 && min > 235) continue;
        if (max < 12) continue;

        const sat = max === 0 ? 0 : (max - min) / max;
        const key = `${Math.round(r / 24) * 24},${Math.round(g / 24) * 24},${Math.round(b / 24) * 24}`;
        const prev = buckets.get(key) ?? { rSum: 0, gSum: 0, bSum: 0, count: 0, score: 0 };
        // Favor chromatic brand colors over neutral grays while keeping pixel frequency important
        const weight = 1 + sat * 2.5;
        prev.rSum += r;
        prev.gSum += g;
        prev.bSum += b;
        prev.count += 1;
        prev.score += weight;
        buckets.set(key, prev);
    }

    const candidates = Array.from(buckets.values())
        .map(b => ({
            rgb: [Math.round(b.rSum / b.count), Math.round(b.gSum / b.count), Math.round(b.bSum / b.count)],
            score: b.score,
        }))
        .sort((a, b) => b.score - a.score);

    if (candidates.length === 0) return null;

    const distinct = [];
    for (const c of candidates) {
        if (distinct.every(d => colorDistance(d.rgb, c.rgb) >= 55)) {
            distinct.push(c);
            if (distinct.length >= 5) break;
        }
    }

    const primaryRgb = distinct[0].rgb;
    const secondaryCandidate = distinct.find((c, idx) => idx > 0 && colorDistance(primaryRgb, c.rgb) >= 65);
    const secondaryRgb = secondaryCandidate ? secondaryCandidate.rgb : darkenRgb(primaryRgb, 0.34);

    return {
        primary: rgbToHex(...primaryRgb),
        secondary: rgbToHex(...secondaryRgb),
        swatches: distinct.map(d => rgbToHex(...d.rgb)),
    };
}

function extractLogoPalette(source, onExtracted) {
    if (typeof source === 'string') {
        const img = new Image();
        img.crossOrigin = 'anonymous';
        img.onload = () => {
            try {
                const res = analyzeImageElement(img);
                if (res) onExtracted(res.primary, res.secondary, res.swatches);
            } catch {
                // Ignore tainted canvas if cross-origin
            }
        };
        img.src = source;
        return;
    }

    const reader = new FileReader();
    reader.onload = e => {
        const img = new Image();
        img.onload = () => {
            const res = analyzeImageElement(img);
            if (res) onExtracted(res.primary, res.secondary, res.swatches);
        };
        img.src = e.target.result;
    };
    reader.readAsDataURL(source);
}

function SignIn({ onSignedIn }) {
    const [email, setEmail] = useState('');
    const [password, setPassword] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    async function submit(e) {
        e.preventDefault();
        setError('');
        setBusy(true);
        try {
            await api('/connexion', { email, password });
            await onSignedIn();
        } catch (err) {
            setError(err.message);
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="min-h-screen flex items-center justify-center p-6 bg-linear-to-br from-slate-950 via-slate-900 to-slate-950">
            <div className="w-full max-w-md rounded-3xl bg-[#fffdf8] border-2 border-amber-500/70 shadow-2xl p-8 space-y-6">
                <div className="text-center space-y-2">
                    <div className="w-12 h-12 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center text-2xl mx-auto shadow-md border border-amber-500/30">
                        ★
                    </div>
                    <h1 className="font-serif-title text-2xl font-bold text-slate-900">
                        GOULIA <span className="text-amber-600">Espace</span>
                    </h1>
                    <p className="text-xs text-gray-500">Connectez-vous pour gérer vos questionnaires et avis clients</p>
                </div>

                <form onSubmit={submit} className="space-y-4">
                    <div>
                        <label className="block text-xs font-bold text-slate-800 mb-1.5">Adresse e-mail</label>
                        <input
                            type="email"
                            required
                            autoComplete="email"
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            className="w-full bg-white border border-amber-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-amber-500"
                            placeholder="proprietaire@etablissement.fr"
                        />
                    </div>
                    <div>
                        <label className="block text-xs font-bold text-slate-800 mb-1.5">Mot de passe</label>
                        <input
                            type="password"
                            required
                            autoComplete="current-password"
                            value={password}
                            onChange={e => setPassword(e.target.value)}
                            className="w-full bg-white border border-amber-200 rounded-xl px-4 py-2.5 text-sm focus:outline-none focus:border-amber-500"
                        />
                    </div>
                    {error && <p role="alert" className="text-xs font-semibold text-rose-600">{error}</p>}
                    <button type="submit" disabled={busy} className="w-full btn-dark-gold py-3 rounded-full text-sm font-bold cursor-pointer">
                        {busy ? 'Connexion...' : 'Se connecter'}
                    </button>
                </form>
            </div>
        </div>
    );
}

function DashboardOverview({ establishment, questionnaires, onSelectQuestionnaire, onNavigate, onToast }) {
    const [stats, setStats] = useState(null);
    const [loadingStats, setLoadingStats] = useState(false);

    function refreshStats() {
        if (!establishment) return;
        setLoadingStats(true);
        api(`/etablissements/${establishment.id}/statistiques`)
            .then(data => setStats(data))
            .catch(() => {})
            .finally(() => setLoadingStats(false));
    }

    useEffect(() => {
        if (!establishment) return;
        let active = true;
        setLoadingStats(true);
        api(`/etablissements/${establishment.id}/statistiques`)
            .then(data => { if (active) setStats(data); })
            .catch(() => {})
            .finally(() => { if (active) setLoadingStats(false); });
        return () => { active = false; };
    }, [establishment?.id]);

    async function handleFastStatus(submissionId, newStatus) {
        try {
            await api(`/reponses/${submissionId}/statut`, { status: newStatus });
            onToast?.(newStatus === 'resolved' ? 'Avis marqué comme résolu !' : 'Avis marqué comme contacté.');
            refreshStats();
        } catch (err) {
            onToast?.(err.message);
        }
    }

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="font-serif-title text-2xl sm:text-3xl font-bold text-slate-900">Tableau de bord</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Vue d'ensemble de la satisfaction de {establishment.name}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    <button type="button" onClick={refreshStats} disabled={loadingStats} className="btn-cream-outline px-4 py-2.5 rounded-full text-xs font-bold cursor-pointer">
                        {loadingStats ? 'Actualisation...' : '↻ Rafraîchir'}
                    </button>
                    <a
                        href={`/espace/donnees/etablissements/${establishment.id}/export`}
                        className="btn-cream-outline px-4 py-2.5 rounded-full text-xs font-bold"
                        title="Télécharger l'historique complet en CSV"
                    >
                        ⬇ Export CSV global
                    </a>
                    <button type="button" onClick={() => onNavigate('questions')} className="btn-gold-main px-5 py-2.5 rounded-full text-xs font-bold cursor-pointer">
                        + Gérer les questionnaires
                    </button>
                </div>
            </div>

            {/* URGENT FEEDBACK ALERT CARD IF ANY */}
            {stats?.pending_critical?.length > 0 && (
                <div className="rounded-2xl p-5 bg-linear-to-r from-rose-50 to-amber-50/50 border-2 border-rose-300 shadow-sm space-y-4">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-full bg-rose-600 text-white flex items-center justify-center text-sm font-bold shadow-sm animate-pulse">
                                🚨
                            </span>
                            <div>
                                <h2 className="text-sm font-bold text-rose-950">Avis critiques à traiter en priorité ({stats.pending_critical_count})</h2>
                                <p className="text-[11px] text-rose-800">Traitez rapidement ces retours clients pour désamorcer les avis négatifs sur Google.</p>
                            </div>
                        </div>
                        <button
                            type="button"
                            onClick={() => onNavigate('responses')}
                            className="btn-cream-outline px-3.5 py-1.5 rounded-full text-xs font-bold text-rose-900 border-rose-300 hover:bg-rose-100 cursor-pointer self-start sm:self-auto"
                        >
                            Voir tous les avis →
                        </button>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                        {stats.pending_critical.map(item => (
                            <div key={item.id} className="bg-white rounded-xl p-3.5 border border-rose-200/80 shadow-xs space-y-2.5 text-xs">
                                <div className="flex items-center justify-between">
                                    <span className="font-bold text-slate-900 truncate">{item.author}</span>
                                    <span className="text-[10px] text-gray-500">{item.date}</span>
                                </div>
                                {item.comment && (
                                    <p className="text-slate-700 italic text-[11px] bg-rose-50/60 p-2 rounded-lg line-clamp-2">
                                        « {item.comment} »
                                    </p>
                                )}
                                <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-rose-100">
                                    {item.phone && (
                                        <a
                                            href={`tel:${item.phone}`}
                                            className="px-2.5 py-1 rounded-full bg-slate-900 text-white font-bold text-[11px] hover:bg-slate-800 flex items-center gap-1"
                                            title="Appeler le client"
                                        >
                                            📞 Appeler
                                        </a>
                                    )}
                                    {item.email && (
                                        <a
                                            href={`mailto:${item.email}`}
                                            className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 font-bold text-[11px] hover:bg-slate-200 border border-slate-200 flex items-center gap-1"
                                            title="Envoyer un e-mail"
                                        >
                                            ✉️ Email
                                        </a>
                                    )}
                                    <button
                                        type="button"
                                        onClick={() => handleFastStatus(item.id, 'contacted')}
                                        className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-bold text-[11px] hover:bg-amber-200 cursor-pointer ml-auto"
                                    >
                                        Contacté
                                    </button>
                                    <button
                                        type="button"
                                        onClick={() => handleFastStatus(item.id, 'resolved')}
                                        className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[11px] hover:bg-emerald-200 cursor-pointer"
                                    >
                                        ✓ Résolu
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="cream-card rounded-2xl p-5">
                    <p className="text-xs font-semibold text-gray-500">Réponses collectées</p>
                    <p className="font-serif-title text-3xl font-bold text-slate-900 mt-2">{stats?.total_submissions ?? '—'}</p>
                </div>
                <div className="cream-card rounded-2xl p-5">
                    <p className="text-xs font-semibold text-gray-500">Satisfaction moyenne / 5</p>
                    <p className="font-serif-title text-3xl font-bold text-amber-600 mt-2">{stats?.avg_5 != null ? `${stats.avg_5} / 5` : '—'}</p>
                </div>
                <div className="cream-card rounded-2xl p-5">
                    <p className="text-xs font-semibold text-gray-500">Note moyenne / 10</p>
                    <p className="font-serif-title text-3xl font-bold text-slate-900 mt-2">{stats?.avg_10 != null ? `${stats.avg_10} / 10` : '—'}</p>
                </div>
                <div className="cream-card rounded-2xl p-5">
                    <p className="text-xs font-semibold text-gray-500">Taux de recommandation</p>
                    <p className="font-serif-title text-3xl font-bold text-emerald-600 mt-2">{stats?.recommend_rate != null ? `${stats.recommend_rate}%` : '—'}</p>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
                <div className="lg:col-span-6 cream-card rounded-2xl p-6 space-y-4">
                    <h2 className="font-serif-title text-lg font-bold text-slate-900">Questionnaires ({questionnaires.length})</h2>
                    {questionnaires.length === 0 ? (
                        <p className="text-xs text-gray-500">Aucun questionnaire pour le moment.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {questionnaires.map(q => (
                                <div key={q.id} className="flex items-center justify-between p-3 rounded-xl bg-white border border-amber-200/70">
                                    <div className="min-w-0 pr-3">
                                        <p className="text-xs font-bold text-slate-900 truncate">{q.draft_title ?? q.title}</p>
                                        <span className={`inline-block mt-1 text-[10px] font-bold px-2 py-0.5 rounded-full border ${STATUS_LABELS[q.status]?.cls ?? ''}`}>
                                            {STATUS_LABELS[q.status]?.label ?? q.status}
                                        </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                        {q.status === 'published' && (
                                            <button
                                                type="button"
                                                onClick={() => { onSelectQuestionnaire(q.id); onNavigate('channels', q.id); }}
                                                className="btn-cream-outline px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer"
                                            >
                                                📲 Partager
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => { onSelectQuestionnaire(q.id); onNavigate('responses', q.id); }}
                                            className="btn-cream-outline px-2.5 py-1.5 rounded-full text-[11px] font-bold cursor-pointer"
                                        >
                                            💬 Avis
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => { onSelectQuestionnaire(q.id); onNavigate('questions', q.id); }}
                                            className="btn-gold-main px-3 py-1.5 rounded-full text-[11px] font-bold cursor-pointer"
                                        >
                                            Ouvrir
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="lg:col-span-6 cream-card rounded-2xl p-6 space-y-4">
                    <h2 className="font-serif-title text-lg font-bold text-slate-900">Derniers commentaires</h2>
                    {!stats?.recent_comments?.length ? (
                        <p className="text-xs text-gray-500">Aucun commentaire enregistré pour le moment.</p>
                    ) : (
                        <div className="space-y-3">
                            {stats.recent_comments.slice(0, 5).map(c => (
                                <div key={c.id} className="p-3 rounded-xl bg-amber-50/40 border border-amber-200/60">
                                    <div className="flex items-center justify-between text-[11px] text-gray-500 mb-1">
                                        <span className="font-bold text-slate-800">{c.author}</span>
                                        <span>{c.date}</span>
                                    </div>
                                    <p className="text-xs text-slate-700 italic">« {c.text} »</p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}

function AddQuestionWizard({ onAdd, onCancel }) {
    const [type, setType] = useState('stars');
    const [title, setTitle] = useState('Dans quelle mesure êtes-vous satisfait de notre service ?');
    const [allowComment, setAllowComment] = useState(false);
    const [required, setRequired] = useState(true);
    const [choices, setChoices] = useState(['Service en salle', 'Qualité des plats']);

    function applyTemplate(key) {
        const tpl = TEMPLATES[key];
        if (!tpl) return;
        setType(tpl.type);
        setTitle(tpl.title);
        if (tpl.choices) setChoices(tpl.choices);
    }

    function submit() {
        if (!title.trim()) return;
        onAdd({
            id: crypto.randomUUID(),
            title: title.trim(),
            description: '',
            type,
            optional: !required,
            allow_comment: allowComment,
            choices: type === 'multiple' ? choices.filter(c => c.trim() !== '') : undefined,
        });
    }

    return (
        <div className="space-y-6">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="font-serif-title text-2xl sm:text-3xl font-bold text-slate-900">Ajouter une question</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Créez une question personnalisée avec aperçu en direct</p>
                </div>
                <button type="button" onClick={onCancel} className="btn-cream-outline px-5 py-2 rounded-full text-xs font-bold cursor-pointer">
                    ‹ Retour à la liste
                </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                {/* Col 1: Type selector */}
                <div className="lg:col-span-4 cream-card rounded-2xl p-5 space-y-3">
                    <h3 className="font-serif-title text-base font-bold text-slate-900">Choisir un type</h3>
                    <div className="space-y-2">
                        {Object.entries(QUESTION_TYPES).map(([key, meta]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setType(key)}
                                className={`w-full text-left rounded-xl p-3 flex items-start justify-between border transition-all cursor-pointer ${
                                    type === key
                                        ? 'border-2 border-amber-500 bg-amber-50/60 shadow-sm'
                                        : 'border-amber-200/50 bg-white hover:border-amber-400'
                                }`}
                            >
                                <div className="flex items-start gap-2.5">
                                    <span>{meta.icon}</span>
                                    <div>
                                        <p className="text-xs font-bold text-slate-900">{meta.label}</p>
                                        <p className="text-[10px] text-gray-500">{meta.desc}</p>
                                    </div>
                                </div>
                                <span className="text-[9px] font-bold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">{meta.badge}</span>
                            </button>
                        ))}
                    </div>

                    <div className="pt-3 border-t border-amber-900/10">
                        <label className="block text-xs font-bold text-slate-900 mb-1.5">✨ Modèles prêts à l'emploi</label>
                        <select
                            defaultValue=""
                            onChange={e => applyTemplate(e.target.value)}
                            className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-semibold"
                        >
                            <option value="">Sélectionner un modèle...</option>
                            <option value="accueil">Qualité de l'accueil</option>
                            <option value="service">Satisfaction globale du service</option>
                            <option value="recommandation">Recommandation (Oui / Non)</option>
                            <option value="aspects">Aspects appréciés (Choix multiple)</option>
                            <option value="amelioration">Suggestions d'amélioration</option>
                        </select>
                    </div>
                </div>

                {/* Col 2: Config */}
                <div className="lg:col-span-5 cream-card rounded-2xl p-5 space-y-4">
                    <h3 className="font-serif-title text-base font-bold text-slate-900">Configurer votre question</h3>
                    <div>
                        <label className="block text-xs font-bold text-slate-800 mb-1.5">Question *</label>
                        <input
                            type="text"
                            maxLength={200}
                            value={title}
                            onChange={e => setTitle(e.target.value)}
                            className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs focus:outline-none focus:border-amber-500"
                        />
                        <p className="text-right text-[10px] text-gray-400 mt-1">{title.length} / 200</p>
                    </div>

                    {type === 'multiple' && (
                        <div className="space-y-2">
                            <label className="block text-xs font-bold text-slate-800">Options (2 à 15)</label>
                            {choices.map((c, idx) => (
                                <div key={idx} className="flex items-center gap-2">
                                    <input
                                        type="text"
                                        maxLength={120}
                                        value={c}
                                        onChange={e => setChoices(choices.map((item, i) => (i === idx ? e.target.value : item)))}
                                        className="flex-1 bg-white border border-amber-200 rounded-lg px-3 py-1.5 text-xs"
                                    />
                                    {choices.length > 2 && (
                                        <button
                                            type="button"
                                            onClick={() => setChoices(choices.filter((_, i) => i !== idx))}
                                            className="text-rose-500 text-xs font-bold px-2 cursor-pointer"
                                        >
                                            ✕
                                        </button>
                                    )}
                                </div>
                            ))}
                            {choices.length < 15 && (
                                <button
                                    type="button"
                                    onClick={() => setChoices([...choices, `Option ${choices.length + 1}`])}
                                    className="text-amber-700 text-xs font-bold hover:underline cursor-pointer"
                                >
                                    + Ajouter une option
                                </button>
                            )}
                        </div>
                    )}

                    <div className="pt-3 border-t border-amber-900/10 space-y-3 text-xs">
                        <label className="flex items-center justify-between cursor-pointer">
                            <span className="font-semibold text-slate-800">Question obligatoire</span>
                            <input type="checkbox" checked={required} onChange={e => setRequired(e.target.checked)} className="accent-amber-600 w-4 h-4" />
                        </label>
                        {type !== 'text' && (
                            <label className="flex items-center justify-between cursor-pointer">
                                <span className="font-semibold text-slate-800">Afficher un commentaire optionnel</span>
                                <input type="checkbox" checked={allowComment} onChange={e => setAllowComment(e.target.checked)} className="accent-amber-600 w-4 h-4" />
                            </label>
                        )}
                    </div>
                </div>

                {/* Col 3: Live preview */}
                <div className="lg:col-span-3 space-y-3">
                    <p className="text-xs font-bold text-slate-900">👁️ Aperçu</p>
                    <div className="bg-linear-to-b from-amber-50 to-amber-100/40 border border-amber-200 rounded-2xl p-5 text-center space-y-4">
                        <h4 className="font-serif-title text-sm font-bold text-slate-900">{title || 'Votre question ici...'}</h4>
                        {type === 'stars' && <div className="text-amber-500 text-xl tracking-widest">★★★★★</div>}
                        {type === 'emoji' && <div className="text-xl space-x-1.5">😢 😕 🙂 😊 🤩</div>}
                        {type === 'boolean' && (
                            <div className="flex justify-center gap-2 text-xs font-bold">
                                <span className="px-3 py-1.5 rounded-xl bg-emerald-500 text-white">👍 Oui</span>
                                <span className="px-3 py-1.5 rounded-xl bg-rose-500 text-white">👎 Non</span>
                            </div>
                        )}
                        {type === 'multiple' && (
                            <div className="space-y-1.5 text-left text-[11px]">
                                {choices.map((c, i) => (
                                    <div key={i} className="bg-white border border-amber-200 px-2.5 py-1.5 rounded-lg">☐ {c}</div>
                                ))}
                            </div>
                        )}
                        {type === 'text' && (
                            <div className="bg-white border border-amber-200 rounded-xl p-2.5 text-left text-[10px] text-gray-400 italic">
                                Écrivez votre commentaire ici...
                            </div>
                        )}
                        {type === 'rating' && (
                            <div className="flex flex-wrap justify-center gap-1 text-[10px] font-bold">
                                {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                                    <span key={n} className="w-5 h-5 rounded-full bg-white border border-amber-300 flex items-center justify-center">{n}</span>
                                ))}
                            </div>
                        )}
                    </div>

                    <button type="button" onClick={submit} className="w-full btn-dark-gold py-3 rounded-full text-xs font-bold cursor-pointer">
                        Ajouter au questionnaire ›
                    </button>
                </div>
            </div>
        </div>
    );
}

function QuestionBuilder({
    establishment,
    questionnaires,
    selectedId,
    onSelectId,
    canWrite,
    isOwner,
    onReload,
    onNavigate,
    onToast,
}) {
    const [detail, setDetail] = useState(null);
    const [title, setTitle] = useState('');
    const [questions, setQuestions] = useState([]);
    const [activeQId, setActiveQId] = useState(null);
    const [newTitle, setNewTitle] = useState('');
    const [wizardOpen, setWizardOpen] = useState(false);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!selectedId) {
            setDetail(null);
            return;
        }
        let active = true;
        api(`/questionnaires/${selectedId}`)
            .then(data => {
                if (!active) return;
                setDetail(data);
                setTitle(data.draft_title ?? data.title);
                const mapped = data.questions.map(editorQuestion);
                setQuestions(mapped);
                setActiveQId(mapped[0]?.id ?? null);
            })
            .catch(err => onToast(err.message));
        return () => { active = false; };
    }, [selectedId]);

    const activeQuestion = useMemo(() => questions.find(q => q.id === activeQId) ?? null, [questions, activeQId]);

    async function createQuestionnaire(e) {
        e.preventDefault();
        if (!newTitle.trim()) return;
        setBusy(true);
        try {
            const res = await api(`/etablissements/${establishment.id}`, { title: newTitle.trim() });
            setNewTitle('');
            await onReload(res.id);
            onToast('Questionnaire créé.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function saveDraft() {
        if (!detail) return;
        setBusy(true);
        try {
            const payload = questions.map(q => ({
                id: q.id,
                title: q.title,
                description: q.description || null,
                type: q.type,
                optional: q.optional,
                allow_comment: Boolean(q.allow_comment),
                ...(q.type === 'multiple' ? { choices: q.choices } : {}),
            }));
            await api(`/questionnaires/${detail.id}`, { title, questions: payload });
            await onReload(detail.id);
            onToast('Brouillon sauvegardé.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function changeStatus(status) {
        if (!detail) return;
        setBusy(true);
        try {
            await api(`/questionnaires/${detail.id}/statut`, { status });
            const refreshed = await api(`/questionnaires/${detail.id}`);
            setDetail(refreshed);
            await onReload(detail.id);
            if (status === 'published') {
                onToast('Questionnaire publié ! Prêt à être diffusé.');
                onNavigate?.('channels', detail.id);
            } else {
                onToast('Statut mis à jour.');
            }
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function duplicateCurrent() {
        if (!detail) return;
        setBusy(true);
        try {
            const res = await api(`/questionnaires/${detail.id}/copie`, {});
            await onReload(res.id);
            onToast('Questionnaire dupliqué.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    function updateQuestion(id, patch) {
        setQuestions(prev => prev.map(q => (q.id === id ? { ...q, ...patch } : q)));
    }

    function duplicateQuestion(q) {
        const copy = { ...q, id: crypto.randomUUID(), title: `${q.title} (copie)` };
        setQuestions(prev => [...prev, copy]);
        setActiveQId(copy.id);
    }

    function deleteQuestion(id) {
        if (questions.length <= 1) {
            onToast('Vous devez conserver au moins une question.');
            return;
        }
        const remaining = questions.filter(q => q.id !== id);
        setQuestions(remaining);
        if (activeQId === id) setActiveQId(remaining[0]?.id ?? null);
    }

    if (wizardOpen) {
        return (
            <AddQuestionWizard
                onCancel={() => setWizardOpen(false)}
                onAdd={q => {
                    setQuestions(prev => [...prev, q]);
                    setActiveQId(q.id);
                    setWizardOpen(false);
                    onToast('Question ajoutée au brouillon.');
                }}
            />
        );
    }

    return (
        <div className="space-y-6">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                    <div className="w-11 h-11 rounded-2xl bg-slate-900 text-amber-400 flex items-center justify-center text-lg shadow-md border border-amber-500/30">
                        📋
                    </div>
                    <div>
                        <h1 className="font-serif-title text-2xl sm:text-3xl font-bold text-slate-900">Gestion du Questionnaire</h1>
                        <p className="text-xs text-gray-500">Créez et personnalisez les questions de votre enquête</p>
                    </div>
                </div>
                {detail && (
                    <div className="flex flex-wrap items-center gap-2">
                        <a
                            href={`/espace/donnees/questionnaires/${detail.id}/apercu`}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-cream-outline px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1"
                        >
                            <span>👁️ Aperçu</span>
                            <span>↗</span>
                        </a>
                        {canWrite && (
                            <>
                                <button
                                    type="button"
                                    onClick={saveDraft}
                                    disabled={busy}
                                    className="btn-cream-outline px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer"
                                    title="Enregistrer le brouillon"
                                >
                                    💾 Sauvegarder
                                </button>
                                <button
                                    type="button"
                                    onClick={() => changeStatus('published')}
                                    disabled={busy}
                                    className="btn-gold-main px-4 py-1.5 rounded-full text-xs font-bold cursor-pointer"
                                    title="Publier les questions"
                                >
                                    ✓ Publier
                                </button>
                                <button
                                    type="button"
                                    onClick={duplicateCurrent}
                                    disabled={busy}
                                    className="btn-cream-outline px-3 py-1.5 rounded-full text-xs font-bold cursor-pointer"
                                    title="Dupliquer"
                                >
                                    Dupliquer
                                </button>
                            </>
                        )}
                    </div>
                )}
            </div>

            {/* Clickable 4-step workflow stepper */}
            <div className="cream-card rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                {[
                    ...(isOwner ? [{ id: 'design', step: '1', label: 'Design & Marque' }] : []),
                    { id: 'questions', step: isOwner ? '2' : '1', label: 'Questions' },
                    { id: 'channels', step: isOwner ? '3' : '2', label: 'Diffusion & QR' },
                    { id: 'responses', step: isOwner ? '4' : '3', label: 'Avis & Stats' },
                ].map(item => (
                    <button
                        key={item.id}
                        type="button"
                        onClick={() => onNavigate?.(item.id, selectedId)}
                        className={`flex-1 min-w-30 flex items-center justify-center gap-2 px-3 py-2 rounded-xl font-bold transition-all cursor-pointer ${
                            item.id === 'questions'
                                ? 'bg-slate-900 text-amber-300 shadow-sm'
                                : 'bg-white/70 text-slate-700 hover:bg-amber-50 border border-amber-200/60'
                        }`}
                    >
                        <span className={`w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-bold ${
                            item.id === 'questions' ? 'bg-amber-400 text-slate-900' : 'bg-amber-100 text-amber-800'
                        }`}>
                            {item.step}
                        </span>
                        <span>{item.label}</span>
                    </button>
                ))}
            </div>

            {/* Questionnaire selector + creation */}
            <div className="cream-card rounded-2xl p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
                <div className="flex items-center gap-3 flex-wrap">
                    <label className="text-xs font-bold text-slate-800">Questionnaire :</label>
                    <select
                        value={selectedId ?? ''}
                        onChange={e => onSelectId(Number(e.target.value) || null)}
                        className="bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-semibold min-w-55"
                    >
                        {questionnaires.length === 0 && <option value="">Aucun questionnaire</option>}
                        {questionnaires.map(q => (
                            <option key={q.id} value={q.id}>
                                {q.draft_title ?? q.title} ({STATUS_LABELS[q.status]?.label ?? q.status})
                            </option>
                        ))}
                    </select>
                    {detail && (
                        <span className={`text-[10px] font-bold px-2.5 py-1 rounded-full border ${STATUS_LABELS[detail.status]?.cls ?? ''}`}>
                            {STATUS_LABELS[detail.status]?.label ?? detail.status}
                        </span>
                    )}
                </div>

                {canWrite && (
                    <form onSubmit={createQuestionnaire} className="flex items-center gap-2">
                        <input
                            type="text"
                            value={newTitle}
                            onChange={e => setNewTitle(e.target.value)}
                            placeholder="Nouveau questionnaire..."
                            maxLength={160}
                            className="bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs w-48"
                        />
                        <button type="submit" disabled={busy} className="btn-gold-main px-4 py-2 rounded-full text-xs font-bold cursor-pointer">
                            + Créer
                        </button>
                    </form>
                )}
            </div>

            {detail && (
                <>
                    {/* Questionnaire Title */}
                    <div className="cream-card rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center gap-3">
                        <label className="text-xs font-bold text-slate-800 shrink-0">Titre du questionnaire :</label>
                        <input
                            type="text"
                            value={title}
                            disabled={!canWrite}
                            maxLength={160}
                            onChange={e => setTitle(e.target.value)}
                            className="flex-1 bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-semibold"
                        />
                    </div>

                    {/* 2-Column Workspace */}
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        {/* Left: Questions list */}
                        <div className="lg:col-span-5 space-y-3">
                            <div className="flex items-center justify-between">
                                <h3 className="font-serif-title text-base font-bold text-slate-900">
                                    Liste des questions ({questions.length})
                                </h3>
                                {canWrite && (
                                    <button
                                        type="button"
                                        onClick={() => setWizardOpen(true)}
                                        className="btn-cream-outline px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer"
                                    >
                                        + Ajouter une question
                                    </button>
                                )}
                            </div>

                            <div className="space-y-2.5">
                                {questions.map((q, index) => {
                                    const meta = QUESTION_TYPES[q.type] ?? QUESTION_TYPES.text;
                                    const isSelected = q.id === activeQId;
                                    return (
                                        <div
                                            key={q.id}
                                            onClick={() => setActiveQId(q.id)}
                                            className={`cream-card rounded-xl p-3 flex items-center justify-between cursor-pointer transition-all ${
                                                isSelected ? 'question-card-selected' : 'hover:border-amber-300'
                                            }`}
                                        >
                                            <div className="flex items-center gap-2.5 min-w-0 pr-2">
                                                <span className="w-6 h-6 rounded-full bg-amber-100 text-amber-900 font-bold text-xs flex items-center justify-center shrink-0">
                                                    {index + 1}
                                                </span>
                                                <span className="w-7 h-7 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-center text-xs shrink-0">
                                                    {meta.icon}
                                                </span>
                                                <p className="text-xs font-bold text-slate-800 truncate">{q.title || 'Sans titre'}</p>
                                            </div>
                                            <div className="flex items-center gap-1.5 shrink-0">
                                                <span className="bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-bold px-2 py-0.5 rounded-full">
                                                    {meta.label}
                                                </span>
                                                {canWrite && (
                                                    <>
                                                        <button
                                                            type="button"
                                                            onClick={e => { e.stopPropagation(); duplicateQuestion(q); }}
                                                            title="Dupliquer"
                                                            className="p-1 text-gray-400 hover:text-amber-600 cursor-pointer"
                                                        >
                                                            ❐
                                                        </button>
                                                        <button
                                                            type="button"
                                                            onClick={e => { e.stopPropagation(); deleteQuestion(q.id); }}
                                                            title="Supprimer"
                                                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                                                        >
                                                            🗑
                                                        </button>
                                                    </>
                                                )}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        </div>

                        {/* Right: Question editor */}
                        <div className="lg:col-span-7 cream-card rounded-2xl p-6">
                            {activeQuestion ? (
                                <div className="space-y-5">
                                    <div className="border-b border-amber-900/10 pb-3 flex items-center justify-between">
                                        <h3 className="font-serif-title text-xl font-bold text-slate-900">✎ Modifier la question</h3>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-800 mb-1.5">Type de question *</label>
                                        <select
                                            disabled={!canWrite}
                                            value={activeQuestion.type}
                                            onChange={e => {
                                                const nextType = e.target.value;
                                                updateQuestion(activeQuestion.id, {
                                                    type: nextType,
                                                    choices: nextType === 'multiple' ? (activeQuestion.choices ?? ['Option 1', 'Option 2']) : undefined,
                                                });
                                            }}
                                            className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs font-semibold"
                                        >
                                            {Object.entries(QUESTION_TYPES).map(([k, m]) => (
                                                <option key={k} value={k}>{m.icon} {m.label}</option>
                                            ))}
                                        </select>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-800 mb-1.5">Question *</label>
                                        <input
                                            type="text"
                                            disabled={!canWrite}
                                            maxLength={200}
                                            value={activeQuestion.title}
                                            onChange={e => updateQuestion(activeQuestion.id, { title: e.target.value })}
                                            className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs"
                                        />
                                        <p className="text-right text-[10px] text-gray-400 mt-1">{activeQuestion.title.length} / 200</p>
                                    </div>

                                    <div>
                                        <label className="block text-xs font-bold text-slate-800 mb-1.5">Description (optionnelle)</label>
                                        <textarea
                                            rows={2}
                                            disabled={!canWrite}
                                            maxLength={500}
                                            value={activeQuestion.description ?? ''}
                                            onChange={e => updateQuestion(activeQuestion.id, { description: e.target.value })}
                                            placeholder="Ajoutez une description si nécessaire..."
                                            className="w-full bg-white border border-amber-200 rounded-xl p-3 text-xs resize-none"
                                        />
                                    </div>

                                    {activeQuestion.type === 'multiple' && (
                                        <div className="space-y-2">
                                            <label className="block text-xs font-bold text-slate-800">Choix proposés</label>
                                            {(activeQuestion.choices ?? []).map((c, idx) => (
                                                <div key={idx} className="flex items-center gap-2">
                                                    <input
                                                        type="text"
                                                        disabled={!canWrite}
                                                        maxLength={120}
                                                        value={c}
                                                        onChange={e => {
                                                            const next = activeQuestion.choices.map((item, i) => (i === idx ? e.target.value : item));
                                                            updateQuestion(activeQuestion.id, { choices: next });
                                                        }}
                                                        className="flex-1 bg-white border border-amber-200 rounded-lg px-3 py-1.5 text-xs"
                                                    />
                                                    {canWrite && activeQuestion.choices.length > 2 && (
                                                        <button
                                                            type="button"
                                                            onClick={() => updateQuestion(activeQuestion.id, { choices: activeQuestion.choices.filter((_, i) => i !== idx) })}
                                                            className="text-rose-500 text-xs font-bold px-2 cursor-pointer"
                                                        >
                                                            ✕
                                                        </button>
                                                    )}
                                                </div>
                                            ))}
                                            {canWrite && (activeQuestion.choices?.length ?? 0) < 15 && (
                                                <button
                                                    type="button"
                                                    onClick={() => updateQuestion(activeQuestion.id, { choices: [...(activeQuestion.choices ?? []), ''] })}
                                                    className="text-amber-700 text-xs font-bold hover:underline cursor-pointer"
                                                >
                                                    + Ajouter un choix
                                                </button>
                                            )}
                                        </div>
                                    )}

                                    <div className="pt-3 border-t border-amber-900/10 space-y-3 text-xs">
                                        <h4 className="font-bold text-slate-800">Options avancées</h4>
                                        <label className="flex items-center justify-between cursor-pointer">
                                            <span className="text-gray-700">Question obligatoire</span>
                                            <input
                                                type="checkbox"
                                                disabled={!canWrite}
                                                checked={!activeQuestion.optional}
                                                onChange={e => updateQuestion(activeQuestion.id, { optional: !e.target.checked })}
                                                className="accent-amber-600 w-4 h-4"
                                            />
                                        </label>
                                        {activeQuestion.type !== 'text' && (
                                            <label className="flex items-center justify-between cursor-pointer">
                                                <span className="text-gray-700">Afficher un commentaire</span>
                                                <input
                                                    type="checkbox"
                                                    disabled={!canWrite}
                                                    checked={Boolean(activeQuestion.allow_comment)}
                                                    onChange={e => updateQuestion(activeQuestion.id, { allow_comment: e.target.checked })}
                                                    className="accent-amber-600 w-4 h-4"
                                                />
                                            </label>
                                        )}
                                    </div>
                                </div>
                            ) : (
                                <p className="text-xs text-gray-500">Sélectionnez une question pour la modifier.</p>
                            )}
                        </div>
                    </div>

                    {/* Footer Actions */}
                    {canWrite && (
                        <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-amber-900/10">
                            <div className="flex items-center gap-2">
                                {detail.status === 'published' && (
                                    <button type="button" onClick={() => changeStatus('suspended')} disabled={busy} className="btn-cream-outline px-5 py-2.5 rounded-full text-xs font-bold cursor-pointer">
                                        Suspendre
                                    </button>
                                )}
                                {detail.status !== 'archived' && (
                                    <button type="button" onClick={() => changeStatus('archived')} disabled={busy} className="btn-cream-outline px-5 py-2.5 rounded-full text-xs font-bold cursor-pointer">
                                        Archiver
                                    </button>
                                )}
                            </div>
                            <div className="flex items-center gap-3">
                                <button type="button" onClick={saveDraft} disabled={busy} className="btn-cream-outline px-6 py-2.5 rounded-full text-xs font-bold cursor-pointer">
                                    💾 Enregistrer comme brouillon
                                </button>
                                <button type="button" onClick={() => changeStatus('published')} disabled={busy} className="btn-gold-main px-7 py-2.5 rounded-full text-xs font-bold cursor-pointer">
                                    ✓ Publier le questionnaire
                                </button>
                            </div>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

function DesignSettings({ establishment, onSaved, onToast }) {
    const [form, setForm] = useState(null);
    const [swatches, setSwatches] = useState([]);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!establishment) return;
        let active = true;
        api(`/etablissements/${establishment.id}/parametres`)
            .then(data => {
                if (!active) return;
                const logoUrl = data.settings?.logo_url ?? '';
                setForm({
                    name: data.name ?? establishment.name,
                    primary: data.settings?.primary ?? '#d4af37',
                    secondary: data.settings?.secondary ?? '#0f172a',
                    theme: data.settings?.theme ?? 'light',
                    timezone: data.settings?.timezone ?? 'Europe/Paris',
                    tagline: data.settings?.tagline ?? 'Votre avis, notre priorité',
                    collect_contact: Boolean(data.settings?.collect_contact),
                    logo_url: logoUrl,
                });
                if (logoUrl) {
                    extractLogoPalette(logoUrl, (_c1, _c2, detected) => {
                        if (active && detected?.length) setSwatches(detected);
                    });
                } else {
                    setSwatches([]);
                }
            })
            .catch(err => onToast(err.message));
        return () => { active = false; };
    }, [establishment?.id]);

    async function handleLogoChange(e) {
        const file = e.target.files?.[0];
        if (!file) return;
        setBusy(true);

        const extracted = await new Promise(resolve => {
            let settled = false;
            extractLogoPalette(file, (c1, c2, detected) => {
                if (!settled) {
                    settled = true;
                    resolve({ primary: c1, secondary: c2, swatches: detected ?? [] });
                }
            });
            setTimeout(() => {
                if (!settled) {
                    settled = true;
                    resolve(null);
                }
            }, 1500);
        });

        const nextPrimary = extracted?.primary ?? form.primary;
        const nextSecondary = extracted?.secondary ?? form.secondary;
        if (extracted) {
            setSwatches(extracted.swatches);
            setForm(prev => ({ ...prev, primary: nextPrimary, secondary: nextSecondary }));
        }

        try {
            const res = await uploadLogoFile(establishment.id, file);
            setForm(prev => ({ ...prev, logo_url: res.logo_url, primary: nextPrimary, secondary: nextSecondary }));
            await api(`/etablissements/${establishment.id}/parametres`, {
                name: form.name,
                primary: nextPrimary,
                secondary: nextSecondary,
                theme: form.theme,
                timezone: form.timezone,
                tagline: form.tagline,
                collect_contact: form.collect_contact,
            });
            await onSaved();
            onToast('Logo importé et palette marque blanche appliquée !');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    function reAnalyzeCurrentLogo() {
        if (!form?.logo_url) return;
        extractLogoPalette(form.logo_url, (c1, c2, detected) => {
            setSwatches(detected ?? []);
            setForm(prev => ({ ...prev, primary: c1, secondary: c2 }));
            onToast('Couleurs extraites du logo ! Cliquez sur Enregistrer pour appliquer.');
        });
    }

    async function submit(e) {
        e.preventDefault();
        setBusy(true);
        try {
            await api(`/etablissements/${establishment.id}/parametres`, {
                name: form.name,
                primary: form.primary,
                secondary: form.secondary,
                theme: form.theme,
                timezone: form.timezone,
                tagline: form.tagline,
                collect_contact: form.collect_contact,
            });
            await onSaved();
            onToast('Design et paramètres enregistrés.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    if (!form) return <p className="text-xs text-gray-500">Chargement...</p>;

    return (
        <div className="space-y-6 max-w-4xl">
            <div>
                <h1 className="font-serif-title text-2xl sm:text-3xl font-bold text-slate-900">Personnaliser le design</h1>
                <p className="text-xs text-gray-500">Logo, couleurs automatiques, thème et collecte des coordonnées</p>
            </div>

            <div className="cream-card rounded-2xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-amber-900/10">
                    <div className="space-y-2">
                        <h3 className="text-sm font-bold text-slate-900">Logo &amp; Marque blanche</h3>
                        <p className="text-xs text-gray-500">PNG, JPG ou WebP (max 2 Mo). Les couleurs du logo sont extraites et adaptées au fond du questionnaire.</p>
                        {swatches.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 pt-1">
                                <span className="text-[11px] font-semibold text-gray-500">Couleurs détectées :</span>
                                {swatches.map(hex => (
                                    <div key={hex} className="flex items-center gap-1 bg-white border border-amber-200 rounded-full pl-1 pr-2 py-0.5 text-[10px] font-mono">
                                        <span className="w-4 h-4 rounded-full border border-black/10" style={{ backgroundColor: hex }} />
                                        <button
                                            type="button"
                                            onClick={() => setForm(prev => ({ ...prev, primary: hex }))}
                                            className="hover:underline font-bold text-slate-700 cursor-pointer"
                                            title="Définir comme couleur principale"
                                        >
                                            1re
                                        </button>
                                        <span className="text-gray-300">/</span>
                                        <button
                                            type="button"
                                            onClick={() => setForm(prev => ({ ...prev, secondary: hex }))}
                                            className="hover:underline font-bold text-slate-700 cursor-pointer"
                                            title="Définir comme couleur secondaire"
                                        >
                                            2e
                                        </button>
                                    </div>
                                ))}
                            </div>
                        )}
                        {form.logo_url && (
                            <button
                                type="button"
                                onClick={reAnalyzeCurrentLogo}
                                className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
                            >
                                🎨 Ré-analyser les couleurs du logo actuel
                            </button>
                        )}
                    </div>
                    <label className="border-2 border-dashed border-amber-400/70 rounded-2xl px-6 py-4 bg-amber-50/40 hover:bg-amber-50 cursor-pointer text-center min-w-55">
                        {form.logo_url ? (
                            <img src={form.logo_url} alt="Logo" className="h-12 mx-auto object-contain mb-1" />
                        ) : (
                            <div className="text-amber-600 text-xl mb-1">☁️</div>
                        )}
                        <span className="text-xs font-bold text-slate-800 block">Télécharger un logo</span>
                        <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoChange} className="hidden" />
                    </label>
                </div>

                {/* Live White-Label Background Preview */}
                <div
                    className="rounded-2xl p-6 transition-all"
                    style={{
                        background: form.theme === 'dark'
                            ? `radial-gradient(circle at 20% 20%, ${form.primary}33, transparent 50%), linear-gradient(145deg, ${form.secondary}, #020617)`
                            : `radial-gradient(circle at 20% 20%, ${form.primary}29, transparent 50%), linear-gradient(145deg, #ffffff, ${form.primary}18, ${form.secondary}18)`,
                    }}
                >
                    <div
                        className="rounded-2xl p-5 flex flex-col sm:flex-row items-center justify-between gap-4 backdrop-blur-md"
                        style={{
                            background: form.theme === 'dark' ? `${form.secondary}e6` : 'rgba(255, 255, 255, 0.94)',
                            border: `2px solid ${form.primary}`,
                            boxShadow: `0 12px 30px ${form.primary}33`,
                            color: form.theme === 'dark' ? '#f8fafc' : '#0f172a',
                        }}
                    >
                        <div className="flex items-center gap-3">
                            {form.logo_url && <img src={form.logo_url} alt="" className="h-10 max-w-30 object-contain" />}
                            <div>
                                <p className="text-[10px] uppercase tracking-wider font-bold opacity-70">Aperçu Marque Blanche</p>
                                <p className="font-serif-title text-base font-bold">{form.name}</p>
                                <p className="text-xs opacity-80">{form.tagline}</p>
                            </div>
                        </div>
                        <span
                            className="px-4 py-2 rounded-full text-xs font-bold text-white shadow-md"
                            style={{
                                background: `linear-gradient(135deg, ${form.secondary}, #000000)`,
                                border: `1px solid ${form.primary}`,
                            }}
                        >
                            Suivant →
                        </span>
                    </div>
                </div>

                <form onSubmit={submit} className="space-y-5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">Nom de l'établissement</label>
                            <input
                                type="text"
                                required
                                maxLength={160}
                                value={form.name}
                                onChange={e => setForm({ ...form, name: e.target.value })}
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">Slogan d'en-tête</label>
                            <input
                                type="text"
                                maxLength={120}
                                value={form.tagline}
                                onChange={e => setForm({ ...form, tagline: e.target.value })}
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs"
                            />
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">Couleur principale (Or / Accent)</label>
                            <div className="flex items-center gap-2">
                                <input type="color" value={form.primary} onChange={e => setForm({ ...form, primary: e.target.value })} className="w-10 h-10 rounded-lg border border-amber-200 cursor-pointer" />
                                <input type="text" value={form.primary} onChange={e => setForm({ ...form, primary: e.target.value })} className="flex-1 bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-mono" />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">Couleur secondaire</label>
                            <div className="flex items-center gap-2">
                                <input type="color" value={form.secondary} onChange={e => setForm({ ...form, secondary: e.target.value })} className="w-10 h-10 rounded-lg border border-amber-200 cursor-pointer" />
                                <input type="text" value={form.secondary} onChange={e => setForm({ ...form, secondary: e.target.value })} className="flex-1 bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-mono" />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">Thème par défaut</label>
                            <select value={form.theme} onChange={e => setForm({ ...form, theme: e.target.value })} className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs">
                                <option value="light">Clair (Ivoire & Or)</option>
                                <option value="dark">Sombre (Nuit & Or)</option>
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1.5">Fuseau horaire</label>
                            <input
                                type="text"
                                required
                                value={form.timezone}
                                onChange={e => setForm({ ...form, timezone: e.target.value })}
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs"
                            />
                        </div>
                    </div>

                    <label className="flex items-center justify-between p-4 rounded-xl bg-amber-50/50 border border-amber-200/70 cursor-pointer">
                        <div>
                            <p className="text-xs font-bold text-slate-900">Collecter les coordonnées client (« Pour mieux vous connaître »)</p>
                            <p className="text-[11px] text-gray-500">Ajoute une étape finale Nom, Prénom, Téléphone et Email sur le questionnaire public</p>
                        </div>
                        <input
                            type="checkbox"
                            checked={form.collect_contact}
                            onChange={e => setForm({ ...form, collect_contact: e.target.checked })}
                            className="accent-amber-600 w-4 h-4"
                        />
                    </label>

                    <div className="flex justify-end">
                        <button type="submit" disabled={busy} className="btn-gold-main px-7 py-2.5 rounded-full text-xs font-bold cursor-pointer">
                            Enregistrer le design
                        </button>
                    </div>
                </form>
            </div>
        </div>
    );
}

function ChannelsView({ establishment, questionnaires, selectedId, onSelectId, onToast }) {
    const selected = questionnaires.find(q => q.id === selectedId) ?? questionnaires[0];
    const [qr, setQr] = useState('');
    const [highResQr, setHighResQr] = useState('');
    const [copied, setCopied] = useState(false);
    const [showPrintModal, setShowPrintModal] = useState(false);

    const publicUrl = selected?.public_token ? new URL('/q/' + selected.public_token, location.origin).href : null;

    useEffect(() => {
        if (!publicUrl) {
            setQr('');
            setHighResQr('');
            return;
        }
        let active = true;
        import('qrcode').then(({ default: QRCode }) => {
            QRCode.toDataURL(publicUrl, { width: 360, margin: 2 }).then(url => {
                if (active) setQr(url);
            });
            QRCode.toDataURL(publicUrl, { width: 1024, margin: 3 }).then(url => {
                if (active) setHighResQr(url);
            });
        });
        return () => { active = false; };
    }, [publicUrl]);

    async function copyLink() {
        if (!publicUrl) return;
        try {
            await navigator.clipboard.writeText(publicUrl);
            setCopied(true);
            onToast?.('Lien copié dans le presse-papier !');
            setTimeout(() => setCopied(false), 2500);
        } catch {
            onToast?.('Impossible de copier automatiquement.');
        }
    }

    const whatsappShareUrl = publicUrl
        ? `https://api.whatsapp.com/send?text=${encodeURIComponent('Votre avis compte pour nous ! Merci de prendre 30 secondes pour nous noter : ' + publicUrl)}`
        : null;

    return (
        <div className="space-y-6 max-w-4xl">
            <div>
                <h1 className="font-serif-title text-2xl sm:text-3xl font-bold text-slate-900">Diffusion & QR Code</h1>
                <p className="text-xs text-gray-500">Diffusez votre questionnaire sur vos tables, comptoirs, réseaux ou par message</p>
            </div>

            <div className="cream-card rounded-2xl p-6 space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-amber-900/10">
                    <div className="flex items-center gap-3">
                        <label className="text-xs font-bold text-slate-800">Questionnaire :</label>
                        <select
                            value={selected?.id ?? ''}
                            onChange={e => onSelectId(Number(e.target.value) || null)}
                            className="bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-semibold"
                        >
                            {questionnaires.map(q => (
                                <option key={q.id} value={q.id}>{q.draft_title ?? q.title} ({STATUS_LABELS[q.status]?.label ?? q.status})</option>
                            ))}
                        </select>
                    </div>
                    {publicUrl && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-100 text-emerald-800 text-[11px] font-bold">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> En ligne & Actif
                        </span>
                    )}
                </div>

                {publicUrl ? (
                    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
                        {/* Left column: Link & quick actions */}
                        <div className="lg:col-span-7 space-y-5">
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1.5">Lien public du questionnaire</label>
                                <div className="flex items-center gap-2">
                                    <input
                                        readOnly
                                        value={publicUrl}
                                        onFocus={e => e.currentTarget.select()}
                                        className="flex-1 bg-white border border-amber-200 rounded-xl px-3.5 py-2.5 text-xs font-mono select-all text-slate-800"
                                    />
                                    <button
                                        type="button"
                                        onClick={copyLink}
                                        className="btn-gold-main px-4 py-2.5 rounded-xl text-xs font-bold shrink-0 cursor-pointer"
                                    >
                                        {copied ? '✓ Copié !' : '📋 Copier'}
                                    </button>
                                </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2.5 pt-1">
                                <a
                                    href={publicUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="btn-cream-outline px-4 py-2 rounded-xl text-xs font-bold flex items-center gap-1.5"
                                >
                                    <span>👁️ Tester le questionnaire</span>
                                    <span>↗</span>
                                </a>
                                {whatsappShareUrl && (
                                    <a
                                        href={whatsappShareUrl}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="px-4 py-2 rounded-xl text-xs font-bold bg-[#25D366] text-white hover:bg-[#20ba59] transition-all flex items-center gap-1.5 shadow-sm"
                                    >
                                        <span>💬 Partager sur WhatsApp</span>
                                    </a>
                                )}
                            </div>

                            <div className="rounded-2xl p-4 bg-amber-50/60 border border-amber-200/80 space-y-2 text-xs">
                                <p className="font-bold text-slate-900">💡 Conseil d'utilisation terrain</p>
                                <p className="text-gray-600 leading-relaxed">
                                    Placez le QR code au plus près du moment de l'expérience client : sur l'addition, sur chaque table, au comptoir ou sur la carte de fidélité. Le temps de réponse moyen est de 30 secondes !
                                </p>
                            </div>
                        </div>

                        {/* Right column: QR Code & Print stand */}
                        <div className="lg:col-span-5 bg-white border border-amber-200 rounded-2xl p-5 flex flex-col items-center text-center space-y-4 shadow-sm">
                            <h3 className="font-serif-title text-sm font-bold text-slate-900">QR Code Prêt pour impression</h3>
                            {qr ? (
                                <img
                                    src={qr}
                                    alt="QR Code"
                                    className="w-44 h-44 rounded-2xl border-2 border-amber-300/80 p-2.5 bg-white shadow-md"
                                />
                            ) : (
                                <div className="w-44 h-44 rounded-2xl bg-amber-50 flex items-center justify-center text-xs text-gray-400">
                                    Génération du QR...
                                </div>
                            )}

                            <div className="w-full space-y-2">
                                <button
                                    type="button"
                                    onClick={() => setShowPrintModal(true)}
                                    className="w-full btn-gold-main py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
                                >
                                    <span>🖨️ Affichette de table (Format A5)</span>
                                </button>
                                {highResQr && (
                                    <a
                                        href={highResQr}
                                        download={`goulia-qrcode-${selected.id}.png`}
                                        className="w-full btn-cream-outline py-2.5 rounded-xl text-xs font-bold flex items-center justify-center gap-2 block"
                                    >
                                        <span>⬇ Télécharger le QR HD (1024px)</span>
                                    </a>
                                )}
                            </div>
                        </div>
                    </div>
                ) : (
                    <div className="text-xs text-amber-900 bg-amber-50/80 border border-amber-200 rounded-2xl p-6 text-center space-y-3">
                        <p className="font-bold text-sm">Ce questionnaire est actuellement en statut « {STATUS_LABELS[selected?.status]?.label ?? selected?.status} ».</p>
                        <p className="text-gray-600 max-w-md mx-auto">
                            Rendez-vous dans la section « Gérer les questions » et cliquez sur <strong>✓ Publier le questionnaire</strong> pour activer son lien public et son QR code.
                        </p>
                    </div>
                )}
            </div>

            {/* PRINT MODAL / CHEVALET DE TABLE */}
            {showPrintModal && (
                <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
                    <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-amber-300 p-6 space-y-6 relative">
                        <div className="flex items-center justify-between border-b border-amber-100 pb-3 no-print">
                            <h3 className="font-serif-title text-base font-bold text-slate-900">Kit Chevalet de table</h3>
                            <button
                                type="button"
                                onClick={() => setShowPrintModal(false)}
                                className="w-8 h-8 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center cursor-pointer"
                            >
                                ✕
                            </button>
                        </div>

                        {/* PRINTABLE CARD AREA (Target of print styles) */}
                        <div
                            id="printable-stand"
                            className="rounded-3xl border-2 border-amber-400 p-8 text-center space-y-5 bg-linear-to-b from-amber-50/40 via-white to-amber-50/40 shadow-inner"
                        >
                            {establishment?.settings?.logo_url ? (
                                <img
                                    src={establishment.settings.logo_url}
                                    alt={establishment.name}
                                    className="h-14 mx-auto object-contain"
                                />
                            ) : (
                                <div className="font-serif-title text-xl font-bold text-slate-900">
                                    {establishment?.name ?? 'GOULIA'}
                                </div>
                            )}

                            <div>
                                <p className="text-[10px] uppercase tracking-widest text-amber-700 font-bold">Votre avis compte énormément</p>
                                <h4 className="font-serif-title text-lg font-bold text-slate-900 mt-1">
                                    {establishment?.settings?.tagline || 'Donnez votre avis en 30 secondes'}
                                </h4>
                            </div>

                            {qr && (
                                <div className="p-3 bg-white rounded-2xl border border-amber-300 shadow-md inline-block mx-auto">
                                    <img src={qr} alt="Scan QR Code" className="w-48 h-48 mx-auto" />
                                </div>
                            )}

                            <div className="space-y-1">
                                <p className="text-xs font-bold text-slate-800">📷 Scannez avec l'appareil photo de votre smartphone</p>
                                <p className="text-[11px] text-gray-500">Sans inscription · Réponses 100% anonymes ou identifiées</p>
                            </div>
                        </div>

                        {/* MODAL ACTIONS */}
                        <div className="flex items-center justify-end gap-3 pt-2 no-print">
                            <button
                                type="button"
                                onClick={() => setShowPrintModal(false)}
                                className="btn-cream-outline px-4 py-2 rounded-full text-xs font-bold cursor-pointer"
                            >
                                Fermer
                            </button>
                            <button
                                type="button"
                                onClick={() => window.print()}
                                className="btn-gold-main px-6 py-2 rounded-full text-xs font-bold cursor-pointer flex items-center gap-2"
                            >
                                <span>🖨️ Lancer l'impression</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}

function ResponsesView({ questionnaires, selectedId, onSelectId, onToast }) {
    const [data, setData] = useState(null);
    const [from, setFrom] = useState('');
    const [to, setTo] = useState('');
    const [filterType, setFilterType] = useState('all'); // all, critical, comments, contact
    const [statusFilter, setStatusFilter] = useState('all'); // all, new, contacted, resolved
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);
    const [busyId, setBusyId] = useState(null);

    useEffect(() => {
        if (!selectedId) return;
        let active = true;
        const params = new URLSearchParams({ page: String(page) });
        if (from) params.set('from', from);
        if (to) params.set('to', to);
        if (filterType !== 'all') params.set('filter', filterType);
        if (statusFilter !== 'all') params.set('status', statusFilter);
        if (search.trim()) params.set('search', search.trim());

        api(`/questionnaires/${selectedId}/reponses?${params}`)
            .then(res => { if (active) setData(res); })
            .catch(err => onToast?.(err.message));
        return () => { active = false; };
    }, [selectedId, from, to, filterType, statusFilter, search, page]);

    async function changeItemStatus(submissionId, newStatus) {
        setBusyId(submissionId);
        try {
            await api(`/reponses/${submissionId}/statut`, { status: newStatus });
            setData(prev => {
                if (!prev) return prev;
                return {
                    ...prev,
                    data: prev.data.map(item => (item.id === submissionId ? { ...item, status: newStatus } : item)),
                };
            });
            onToast?.(`Statut mis à jour : ${newStatus === 'resolved' ? 'Résolu' : newStatus === 'contacted' ? 'Contacté' : 'Nouveau'}`);
        } catch (err) {
            onToast?.(err.message);
        } finally {
            setBusyId(null);
        }
    }

    const csvParams = new URLSearchParams({ csv: '1' });
    if (from) csvParams.set('from', from);
    if (to) csvParams.set('to', to);
    if (filterType !== 'all') csvParams.set('filter', filterType);
    if (statusFilter !== 'all') csvParams.set('status', statusFilter);
    if (search.trim()) csvParams.set('search', search.trim());

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="font-serif-title text-2xl sm:text-3xl font-bold text-slate-900">Avis & Retours clients</h1>
                    <p className="text-xs text-gray-500">Traitez et filtrez les avis de vos clients en quelques clics</p>
                </div>
                {selectedId && (
                    <a
                        href={`/espace/donnees/questionnaires/${selectedId}/reponses?${csvParams}`}
                        className="btn-gold-main px-5 py-2.5 rounded-full text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
                    >
                        <span>⬇ Exporter les avis (CSV)</span>
                    </a>
                )}
            </div>

            {/* FILTERS TOOLBAR */}
            <div className="cream-card rounded-2xl p-5 space-y-4">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
                    <div className="md:col-span-4">
                        <select
                            value={selectedId ?? ''}
                            onChange={e => { setPage(1); onSelectId(Number(e.target.value) || null); }}
                            className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-bold"
                        >
                            {questionnaires.map(q => (
                                <option key={q.id} value={q.id}>{q.draft_title ?? q.title}</option>
                            ))}
                        </select>
                    </div>
                    <div className="md:col-span-5">
                        <input
                            type="search"
                            value={search}
                            onChange={e => { setPage(1); setSearch(e.target.value); }}
                            placeholder="🔍 Rechercher par mot-clé, nom, email, téléphone..."
                            className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs"
                        />
                    </div>
                    <div className="md:col-span-3 flex items-center gap-2">
                        <input
                            type="date"
                            value={from}
                            onChange={e => { setPage(1); setFrom(e.target.value); }}
                            className="w-full bg-white border border-amber-200 rounded-xl px-2 py-1.5 text-[11px]"
                            title="Date de début"
                        />
                        <span className="text-gray-400 text-xs">à</span>
                        <input
                            type="date"
                            value={to}
                            onChange={e => { setPage(1); setTo(e.target.value); }}
                            className="w-full bg-white border border-amber-200 rounded-xl px-2 py-1.5 text-[11px]"
                            title="Date de fin"
                        />
                    </div>
                </div>

                {/* Filter Chips */}
                <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-amber-900/10 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-gray-500 font-semibold mr-1">Filtrer par :</span>
                        {[
                            { id: 'all', label: 'Tous' },
                            { id: 'critical', label: '🚨 Alertes (≤ 2/5)' },
                            { id: 'comments', label: '💬 Avec commentaire' },
                            { id: 'contact', label: '📞 Avec coordonnées' },
                        ].map(f => (
                            <button
                                key={f.id}
                                type="button"
                                onClick={() => { setPage(1); setFilterType(f.id); }}
                                className={`px-3 py-1 rounded-full font-bold transition-all cursor-pointer ${
                                    filterType === f.id
                                        ? 'bg-slate-900 text-amber-300 shadow-xs'
                                        : 'bg-white border border-amber-200 text-slate-700 hover:bg-amber-50'
                                }`}
                            >
                                {f.label}
                            </button>
                        ))}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-gray-500 font-semibold mr-1">Statut :</span>
                        {[
                            { id: 'all', label: 'Tous' },
                            { id: 'new', label: 'Nouveaux' },
                            { id: 'contacted', label: 'Contactés' },
                            { id: 'resolved', label: 'Résolus' },
                        ].map(s => (
                            <button
                                key={s.id}
                                type="button"
                                onClick={() => { setPage(1); setStatusFilter(s.id); }}
                                className={`px-2.5 py-1 rounded-full text-[11px] font-bold transition-all cursor-pointer ${
                                    statusFilter === s.id
                                        ? 'bg-amber-600 text-white'
                                        : 'bg-white/80 border border-amber-200/80 text-gray-600 hover:bg-amber-50'
                                }`}
                            >
                                {s.label}
                            </button>
                        ))}
                    </div>
                </div>
            </div>

            {/* RESPONSES CARDS */}
            {data && (
                <>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                        <div className="cream-card rounded-2xl p-4">
                            <p className="text-xs text-gray-500">Moyenne Émojis</p>
                            <p className="font-serif-title text-2xl font-bold text-slate-900 mt-1">
                                {data.metrics.emoji.count ? `${(data.metrics.emoji.sum / data.metrics.emoji.count).toFixed(1)} / 5 (${data.metrics.emoji.count})` : '—'}
                            </p>
                        </div>
                        <div className="cream-card rounded-2xl p-4">
                            <p className="text-xs text-gray-500">Moyenne Étoiles</p>
                            <p className="font-serif-title text-2xl font-bold text-amber-600 mt-1">
                                {data.metrics.stars?.count ? `${(data.metrics.stars.sum / data.metrics.stars.count).toFixed(1)} / 5 (${data.metrics.stars.count})` : '—'}
                            </p>
                        </div>
                        <div className="cream-card rounded-2xl p-4">
                            <p className="text-xs text-gray-500">Moyenne Notes / 10</p>
                            <p className="font-serif-title text-2xl font-bold text-slate-900 mt-1">
                                {data.metrics.rating.count ? `${(data.metrics.rating.sum / data.metrics.rating.count).toFixed(1)} / 10 (${data.metrics.rating.count})` : '—'}
                            </p>
                        </div>
                    </div>

                    <div className="space-y-3">
                        {data.data.length === 0 ? (
                            <div className="cream-card rounded-2xl p-8 text-center text-xs text-gray-500 space-y-2">
                                <p className="text-base font-bold text-slate-800">Aucun avis correspondant aux critères sélectionnés</p>
                                <p className="text-gray-400">Essayez de réinitialiser la recherche ou les filtres.</p>
                            </div>
                        ) : (
                            data.data.map(row => {
                                const currentStatus = row.status ?? 'new';
                                return (
                                    <div
                                        key={row.id}
                                        className={`cream-card rounded-2xl p-5 space-y-3 transition-all ${
                                            row.is_critical && currentStatus !== 'resolved'
                                                ? 'border-2 border-rose-300 bg-linear-to-r from-rose-50/40 to-white'
                                                : ''
                                        }`}
                                    >
                                        {/* Card Header */}
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-3 border-b border-amber-900/10 text-xs">
                                            <div className="flex items-center gap-2 flex-wrap">
                                                <span className="font-bold text-slate-900 text-sm">
                                                    {row.contact ? `${row.contact.first_name ?? ''} ${row.contact.last_name ?? ''}`.trim() || 'Client' : 'Visiteur anonyme'}
                                                </span>
                                                {row.is_critical && (
                                                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-700 font-bold text-[10px] border border-rose-200">
                                                        🚨 Alerte critique
                                                    </span>
                                                )}
                                                <span className="text-gray-400 text-[11px]">{row.date} UTC · v{row.version}</span>
                                            </div>

                                            {/* Status Selector + Contact Quick Actions */}
                                            <div className="flex items-center gap-2 self-start sm:self-auto">
                                                {row.contact?.phone && (
                                                    <>
                                                        <a
                                                            href={`tel:${row.contact.phone}`}
                                                            className="px-2.5 py-1 rounded-full bg-slate-900 text-white font-bold text-[11px] hover:bg-slate-800"
                                                            title="Appeler"
                                                        >
                                                            📞 {row.contact.phone}
                                                        </a>
                                                        <a
                                                            href={`https://api.whatsapp.com/send?phone=${row.contact.phone.replace(/[^0-9]/g, '')}`}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="px-2.5 py-1 rounded-full bg-[#25D366] text-white font-bold text-[11px] hover:bg-[#20ba59]"
                                                            title="Ouvrir WhatsApp"
                                                        >
                                                            💬 WhatsApp
                                                        </a>
                                                    </>
                                                )}
                                                {row.contact?.email && (
                                                    <a
                                                        href={`mailto:${row.contact.email}`}
                                                        className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 font-bold text-[11px] hover:bg-slate-200 border border-slate-200"
                                                        title="Envoyer un email"
                                                    >
                                                        ✉️
                                                    </a>
                                                )}

                                                {/* Status Dropdown Pill */}
                                                <select
                                                    value={currentStatus}
                                                    disabled={busyId === row.id}
                                                    onChange={e => changeItemStatus(row.id, e.target.value)}
                                                    className={`rounded-full px-3 py-1 font-bold text-[11px] cursor-pointer border ${
                                                        currentStatus === 'resolved'
                                                            ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                                            : currentStatus === 'contacted'
                                                            ? 'bg-amber-100 text-amber-800 border-amber-300'
                                                            : 'bg-rose-100 text-rose-800 border-rose-300'
                                                    }`}
                                                >
                                                    <option value="new">🚨 À traiter</option>
                                                    <option value="contacted">📞 Contacté</option>
                                                    <option value="resolved">✓ Résolu</option>
                                                </select>
                                            </div>
                                        </div>

                                        {/* Answers List */}
                                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-1">
                                            {row.answers.map((a, i) => (
                                                <div key={i} className="bg-amber-50/50 rounded-xl p-3 border border-amber-200/60">
                                                    <dt className="font-bold text-slate-800">{a.question}</dt>
                                                    <dd className="text-gray-700 mt-1 font-semibold">{a.answer}</dd>
                                                </div>
                                            ))}
                                        </dl>
                                    </div>
                                );
                            })
                        )}
                    </div>

                    {data.last_page > 1 && (
                        <div className="flex items-center justify-between text-xs pt-2">
                            <button
                                type="button"
                                disabled={data.current_page <= 1}
                                onClick={() => setPage(p => p - 1)}
                                className="btn-cream-outline px-4 py-2 rounded-full font-bold cursor-pointer"
                            >
                                ‹ Précédent
                            </button>
                            <span>Page {data.current_page} / {data.last_page}</span>
                            <button
                                type="button"
                                disabled={data.current_page >= data.last_page}
                                onClick={() => setPage(p => p + 1)}
                                className="btn-cream-outline px-4 py-2 rounded-full font-bold cursor-pointer"
                            >
                                Suivant ›
                            </button>
                        </div>
                    )}
                </>
            )}
        </div>
    );
}

function ClientsView({ establishment, onToast }) {
    const [data, setData] = useState(null);
    const [search, setSearch] = useState('');
    const [page, setPage] = useState(1);

    useEffect(() => {
        if (!establishment) return;
        let active = true;
        const params = new URLSearchParams({ page: String(page) });
        if (search.trim()) params.set('search', search.trim());
        api(`/etablissements/${establishment.id}/clients?${params}`)
            .then(res => { if (active) setData(res); })
            .catch(err => onToast?.(err.message));
        return () => { active = false; };
    }, [establishment?.id, search, page]);

    return (
        <div className="space-y-6">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                <div>
                    <h1 className="font-serif-title text-2xl sm:text-3xl font-bold text-slate-900">Clients & Contacts</h1>
                    <p className="text-xs text-gray-500">Coordonnées et profils de vos clients collectés lors des questionnaires</p>
                </div>
                {establishment && (
                    <a
                        href={`/espace/donnees/etablissements/${establishment.id}/export`}
                        className="btn-gold-main px-5 py-2.5 rounded-full text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
                        title="Télécharger toutes les données clients au format CSV"
                    >
                        <span>⬇ Export CSV complet</span>
                    </a>
                )}
            </div>

            {/* SEARCH BAR */}
            <div className="cream-card rounded-2xl p-4">
                <input
                    type="search"
                    value={search}
                    onChange={e => { setPage(1); setSearch(e.target.value); }}
                    placeholder="🔍 Rechercher un client par nom, prénom, email ou téléphone..."
                    className="w-full bg-white border border-amber-200 rounded-xl px-4 py-2.5 text-xs focus:outline-none focus:border-amber-500"
                />
            </div>

            <div className="cream-card rounded-2xl overflow-hidden shadow-sm">
                {!data?.data?.length ? (
                    <div className="p-8 text-center text-xs text-gray-500 space-y-1">
                        <p className="font-bold text-slate-800 text-sm">Aucun client trouvé</p>
                        <p>Les coordonnées s'affichent dès qu'un client remplit l'étape finale du questionnaire.</p>
                    </div>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                            <thead className="bg-amber-50/80 border-b border-amber-200/70 text-slate-800">
                                <tr>
                                    <th className="p-3.5 font-bold">Client</th>
                                    <th className="p-3.5 font-bold">Téléphone</th>
                                    <th className="p-3.5 font-bold">Email</th>
                                    <th className="p-3.5 font-bold">Questionnaire</th>
                                    <th className="p-3.5 font-bold">Date</th>
                                    <th className="p-3.5 font-bold text-right">Actions rapides</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-amber-900/10">
                                {data.data.map(row => {
                                    const fullName = `${row.contact?.first_name ?? ''} ${row.contact?.last_name ?? ''}`.trim() || 'Client sans nom';
                                    const initials = `${(row.contact?.first_name?.[0] ?? '').toUpperCase()}${(row.contact?.last_name?.[0] ?? '').toUpperCase()}` || '👤';
                                    return (
                                        <tr key={row.id} className="hover:bg-amber-50/30 transition-colors">
                                            <td className="p-3.5 font-semibold text-slate-900">
                                                <div className="flex items-center gap-2.5">
                                                    <span className="w-8 h-8 rounded-full bg-slate-900 text-amber-300 font-bold flex items-center justify-center text-xs shrink-0">
                                                        {initials}
                                                    </span>
                                                    <span>{fullName}</span>
                                                </div>
                                            </td>
                                            <td className="p-3.5 font-mono">{row.contact?.phone || '—'}</td>
                                            <td className="p-3.5">{row.contact?.email || '—'}</td>
                                            <td className="p-3.5 text-gray-700">{row.questionnaire}</td>
                                            <td className="p-3.5 text-gray-500 text-[11px]">{row.submitted_at}</td>
                                            <td className="p-3.5 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {row.contact?.phone && (
                                                        <>
                                                            <a
                                                                href={`tel:${row.contact.phone}`}
                                                                className="px-2.5 py-1 rounded-full bg-slate-900 text-white font-bold text-[10px] hover:bg-slate-800"
                                                                title="Appeler"
                                                            >
                                                                📞 Appeler
                                                            </a>
                                                            <a
                                                                href={`https://api.whatsapp.com/send?phone=${row.contact.phone.replace(/[^0-9]/g, '')}`}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="px-2.5 py-1 rounded-full bg-[#25D366] text-white font-bold text-[10px] hover:bg-[#20ba59]"
                                                                title="WhatsApp"
                                                            >
                                                                💬 WhatsApp
                                                            </a>
                                                        </>
                                                    )}
                                                    {row.contact?.email && (
                                                        <a
                                                            href={`mailto:${row.contact.email}`}
                                                            className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-800 font-bold text-[10px] hover:bg-slate-200 border border-slate-200"
                                                            title="Email"
                                                        >
                                                            ✉️ Email
                                                        </a>
                                                    )}
                                                </div>
                                            </td>
                                        </tr>
                                    );
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </div>

            {data?.last_page > 1 && (
                <div className="flex items-center justify-between text-xs pt-2">
                    <button
                        type="button"
                        disabled={data.current_page <= 1}
                        onClick={() => setPage(p => p - 1)}
                        className="btn-cream-outline px-4 py-2 rounded-full font-bold cursor-pointer"
                    >
                        ‹ Précédent
                    </button>
                    <span>Page {data.current_page} / {data.last_page}</span>
                    <button
                        type="button"
                        disabled={data.current_page >= data.last_page}
                        onClick={() => setPage(p => p + 1)}
                        className="btn-cream-outline px-4 py-2 rounded-full font-bold cursor-pointer"
                    >
                        Suivant ›
                    </button>
                </div>
            )}
        </div>
    );
}

function MembersAndAdminView({ establishment, devmecaAdmin, onReload, onToast }) {
    const [members, setMembers] = useState([]);
    const [email, setEmail] = useState('');
    const [role, setRole] = useState('manager');
    const [tenants, setTenants] = useState([]);

    useEffect(() => {
        if (!establishment || establishment.role !== 'owner') return;
        api(`/etablissements/${establishment.id}/parametres`)
            .then(data => setMembers(data.members ?? []))
            .catch(() => {});
    }, [establishment?.id, establishment?.role]);

    useEffect(() => {
        if (!devmecaAdmin) return;
        api('/devmeca').then(setTenants).catch(() => {});
    }, [devmecaAdmin]);

    async function addMember(e) {
        e.preventDefault();
        try {
            await api(`/etablissements/${establishment.id}/membres`, { email, role });
            setEmail('');
            const updated = await api(`/etablissements/${establishment.id}/parametres`);
            setMembers(updated.members ?? []);
            onToast('Membre mis à jour.');
        } catch (err) {
            onToast(err.message);
        }
    }

    async function toggleTenant(tenant) {
        try {
            await api(`/devmeca/${tenant.id}`, { active: !tenant.active });
            setTenants(await api('/devmeca'));
            await onReload();
        } catch (err) {
            onToast(err.message);
        }
    }

    return (
        <div className="space-y-6 max-w-4xl">
            <div>
                <h1 className="font-serif-title text-2xl sm:text-3xl font-bold text-slate-900">Paramètres & Membres</h1>
                <p className="text-xs text-gray-500">Gérez les accès de votre équipe</p>
            </div>

            {establishment?.role === 'owner' ? (
                <div className="cream-card rounded-2xl p-6 space-y-5">
                    <h3 className="font-serif-title text-lg font-bold text-slate-900">Membres de l'établissement</h3>
                    <div className="space-y-2">
                        {members.map(m => (
                            <div key={m.id} className="flex items-center justify-between p-3 rounded-xl bg-white border border-amber-200/60 text-xs">
                                <div>
                                    <p className="font-bold text-slate-900">{m.name}</p>
                                    <p className="text-gray-500">{m.email}</p>
                                </div>
                                <span className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-bold">{m.role}</span>
                            </div>
                        ))}
                    </div>

                    <form onSubmit={addMember} className="flex flex-wrap items-center gap-3 pt-4 border-t border-amber-900/10">
                        <input
                            type="email"
                            required
                            value={email}
                            onChange={e => setEmail(e.target.value)}
                            placeholder="E-mail du membre"
                            className="flex-1 min-w-50 bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs"
                        />
                        <select value={role} onChange={e => setRole(e.target.value)} className="bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-semibold">
                            <option value="manager">Manager</option>
                            <option value="viewer">Viewer</option>
                            <option value="remove">Retirer l'accès</option>
                        </select>
                        <button type="submit" className="btn-gold-main px-5 py-2 rounded-full text-xs font-bold cursor-pointer">
                            Appliquer
                        </button>
                    </form>
                </div>
            ) : (
                <div className="cream-card rounded-2xl p-6 text-xs text-gray-600">
                    Seul le propriétaire de l'établissement peut gérer les membres.
                </div>
            )}

            {devmecaAdmin && (
                <div className="cream-card rounded-2xl p-6 space-y-4">
                    <h3 className="font-serif-title text-lg font-bold text-slate-900">Administration Devmeca</h3>
                    <div className="space-y-2">
                        {tenants.map(t => (
                            <div key={t.id} className="flex items-center justify-between p-3 rounded-xl bg-white border border-amber-200/60 text-xs">
                                <span className="font-bold text-slate-900">{t.name}</span>
                                <button type="button" onClick={() => toggleTenant(t)} className="btn-cream-outline px-4 py-1.5 rounded-full font-bold cursor-pointer">
                                    {t.active ? 'Suspendre' : 'Réactiver'}
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}

const VALID_SECTIONS = ['dashboard', 'questions', 'design', 'channels', 'responses', 'clients', 'settings'];

function parseHash() {
    const raw = window.location.hash.replace(/^#/, '');
    if (!raw) return { section: 'dashboard', qId: null };
    const [sec, query] = raw.split('?');
    const section = VALID_SECTIONS.includes(sec) ? sec : 'dashboard';
    const params = new URLSearchParams(query || '');
    const qParam = Number(params.get('q'));
    return { section, qId: Number.isFinite(qParam) && qParam > 0 ? qParam : null };
}

function writeHash(section, qId, push = false) {
    const next = qId ? `#${section}?q=${qId}` : `#${section}`;
    if (window.location.hash !== next) {
        if (push) window.history.pushState(null, '', next);
        else window.history.replaceState(null, '', next);
    }
}

function Workspace() {
    const initialRoute = useMemo(() => parseHash(), []);
    const [session, setSession] = useState(undefined);
    const [establishmentId, setEstablishmentId] = useState(null);
    const [selectedQuestionnaireId, setSelectedQuestionnaireId] = useState(initialRoute.qId);
    const [section, setSection] = useState(initialRoute.section);
    const [toast, setToast] = useState('');
    const [alertCount, setAlertCount] = useState(0);

    function showToast(msg) {
        setToast(msg);
        setTimeout(() => setToast(''), 3200);
    }

    function navigate(nextSection, nextQId = selectedQuestionnaireId) {
        const target = VALID_SECTIONS.includes(nextSection) ? nextSection : 'dashboard';
        setSection(target);
        if (nextQId !== undefined) setSelectedQuestionnaireId(nextQId);
        writeHash(target, nextQId, true);
    }

    function selectQuestionnaire(qId) {
        setSelectedQuestionnaireId(qId);
        writeHash(section, qId);
    }

    function switchEstablishment(id) {
        setEstablishmentId(id);
        api(`/etablissements/${id}/statistiques`)
            .then(s => setAlertCount(s.pending_critical_count ?? 0))
            .catch(() => {});
    }

    useEffect(() => {
        function syncFromUrl() {
            const parsed = parseHash();
            setSection(parsed.section);
            if (parsed.qId) setSelectedQuestionnaireId(parsed.qId);
        }
        window.addEventListener('hashchange', syncFromUrl);
        window.addEventListener('popstate', syncFromUrl);
        return () => {
            window.removeEventListener('hashchange', syncFromUrl);
            window.removeEventListener('popstate', syncFromUrl);
        };
    }, []);

    async function load(preferredQId) {
        try {
            const data = await api('/');
            setSession(data);
            const firstEst = data.establishments[0]?.id ?? null;
            const targetEst = data.establishments.some(e => e.id === establishmentId) ? establishmentId : firstEst;
            setEstablishmentId(targetEst);

            if (targetEst) {
                api(`/etablissements/${targetEst}/statistiques`)
                    .then(s => setAlertCount(s.pending_critical_count ?? 0))
                    .catch(() => {});
            }

            if (preferredQId !== undefined) {
                setSelectedQuestionnaireId(preferredQId);
                writeHash(section, preferredQId);
            } else {
                setSelectedQuestionnaireId(prev => {
                    const resolved = data.questionnaires.some(q => q.id === prev)
                        ? prev
                        : (data.questionnaires[0]?.id ?? null);
                    writeHash(section, resolved);
                    return resolved;
                });
            }
        } catch (err) {
            if (err.status === 401) setSession(null);
            else showToast(err.message);
        }
    }

    useEffect(() => { load(); }, []);

    if (session === undefined) {
        return <div className="min-h-screen flex items-center justify-center text-sm font-semibold text-gray-500">Chargement de l'espace...</div>;
    }
    if (session === null) {
        return <SignIn onSignedIn={() => load()} />;
    }

    const establishment = session.establishments.find(e => e.id === establishmentId) ?? session.establishments[0];
    const questionnaires = session.questionnaires.filter(q => q.establishment_id === establishment?.id);
    const canWrite = establishment && ['owner', 'manager'].includes(establishment.role);
    const publishedToken = questionnaires.find(q => q.status === 'published')?.public_token ?? null;

    const navItems = [
        { id: 'dashboard', label: 'Tableau de bord', icon: '🏠' },
        { id: 'questions', label: 'Gérer les questions', icon: '📝' },
        { id: 'design', label: 'Personnaliser le design', icon: '🎨', ownerOnly: true },
        { id: 'channels', label: 'Choisir les canaux', icon: '📲' },
        { id: 'responses', label: 'Avis & Commentaires', icon: '💬' },
        { id: 'clients', label: 'Clients', icon: '👥' },
        { id: 'settings', label: 'Paramètres & Membres', icon: '⚙️' },
    ];

    return (
        <div className="min-h-screen flex overflow-x-hidden">
            {/* LEFT SIDEBAR */}
            <aside className="w-64 sidebar-luxe shrink-0 hidden md:flex flex-col justify-between text-gray-300 text-xs">
                <div>
                    <div className="p-6 text-center border-b border-white/10">
                        <div className="text-amber-400 text-2xl mb-1">★</div>
                        <div className="font-serif-title text-xl font-bold text-white tracking-wide">
                            Satisfaction<span className="text-amber-400">+</span>
                        </div>
                        <div className="text-[9px] uppercase tracking-widest text-amber-500/80 mt-1">Écoutez · Améliorez · Fidélisez</div>
                    </div>

                    <nav className="mt-4 space-y-1">
                        {navItems
                            .filter(item => !item.ownerOnly || establishment?.role === 'owner')
                            .map(item => (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => navigate(item.id)}
                                    className={`w-full flex items-center justify-between gap-3 px-6 py-3 text-left transition-colors cursor-pointer ${
                                        section === item.id ? 'nav-item-active font-bold' : 'text-gray-300 hover:text-white hover:bg-white/5'
                                    }`}
                                >
                                    <span className="flex items-center gap-3">
                                        <span>{item.icon}</span>
                                        <span>{item.label}</span>
                                    </span>
                                    <span className="flex items-center gap-1.5">
                                        {item.id === 'questions' && questionnaires.length > 0 && (
                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                                                {questionnaires.length}
                                            </span>
                                        )}
                                        {item.id === 'responses' && alertCount > 0 && (
                                            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-rose-500 text-white animate-pulse shadow-xs">
                                                {alertCount}
                                            </span>
                                        )}
                                    </span>
                                </button>
                            ))}
                    </nav>
                </div>

                <div className="p-4 border-t border-white/10">
                    {establishment && (
                        <div className="flex items-center justify-between">
                            <div className="min-w-0">
                                <p className="text-xs font-bold text-white truncate">{establishment.name}</p>
                                <p className="text-[10px] text-amber-400 capitalize">{establishment.role}</p>
                            </div>
                            <button
                                type="button"
                                onClick={async () => { await api('/deconnexion', {}); setSession(null); }}
                                className="text-[11px] text-gray-400 hover:text-white cursor-pointer"
                            >
                                Quitter
                            </button>
                        </div>
                    )}
                </div>
            </aside>

            {/* MAIN CONTENT */}
            <div className="flex-1 flex flex-col min-w-0 cream-dashboard-bg">
                <header className="h-16 px-6 border-b border-amber-900/10 flex items-center justify-between bg-white/70 backdrop-blur-md sticky top-0 z-30">
                    <div className="flex items-center gap-3">
                        {session.establishments.length > 1 ? (
                            <select
                                value={establishment?.id ?? ''}
                                onChange={e => switchEstablishment(Number(e.target.value))}
                                className="bg-white border border-amber-200 rounded-full px-4 py-1.5 text-xs font-bold text-slate-900 shadow-2xs"
                            >
                                {session.establishments.map(est => (
                                    <option key={est.id} value={est.id}>{est.name}</option>
                                ))}
                            </select>
                        ) : (
                            <div className="flex items-center gap-2 bg-white border border-amber-200/80 rounded-full px-3.5 py-1.5 shadow-2xs">
                                {establishment?.settings?.logo_url && (
                                    <img src={establishment.settings.logo_url} alt="" className="w-5 h-5 rounded-full object-cover" />
                                )}
                                <span className="text-xs font-bold text-slate-900">{establishment?.name}</span>
                                {establishment?.settings?.tagline && (
                                    <span className="hidden lg:inline text-[11px] text-gray-500 border-l border-amber-200 pl-2 truncate max-w-50">
                                        {establishment.settings.tagline}
                                    </span>
                                )}
                                <span className="bg-emerald-100 text-emerald-700 text-[10px] font-bold px-2 py-0.5 rounded-full">Actif</span>
                            </div>
                        )}

                        {/* TIME SAVER: QUICK LINK TO TEST PUBLISHED SURVEY */}
                        {publishedToken && (
                            <a
                                href={`/q/${publishedToken}`}
                                target="_blank"
                                rel="noreferrer"
                                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-amber-50 hover:bg-amber-100 text-amber-900 text-xs font-bold border border-amber-300 transition-colors shadow-2xs"
                                title="Tester le questionnaire public dans un nouvel onglet"
                            >
                                <span>👁️ Tester le questionnaire</span>
                                <span className="text-[10px]">↗</span>
                            </a>
                        )}

                        {/* TIME SAVER: QUICK NOTIFICATION OF PENDING REVIEWS */}
                        {alertCount > 0 && (
                            <button
                                type="button"
                                onClick={() => navigate('responses')}
                                className="hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-rose-50 text-rose-800 text-xs font-bold border border-rose-300 hover:bg-rose-100 transition-colors cursor-pointer animate-pulse"
                                title="Voir les avis critiques en attente"
                            >
                                <span>🚨 {alertCount} avis à traiter</span>
                            </button>
                        )}
                    </div>

                    <div className="flex items-center gap-2.5">
                        <button
                            type="button"
                            onClick={async () => { await api('/deconnexion', {}); setSession(null); }}
                            className="btn-cream-outline px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer hover:bg-rose-50 hover:text-rose-700 hover:border-rose-300 transition-colors"
                        >
                            Déconnexion
                        </button>
                    </div>
                </header>

                {/* TIME SAVER: SLEEK MOBILE/TABLET NAVIGATION TABS (REPLACES NATIVE DROPDOWN SELECT) */}
                <div className="md:hidden flex items-center gap-1.5 overflow-x-auto px-4 py-2 bg-white/90 backdrop-blur-md border-b border-amber-900/10 sticky top-16 z-20 no-scrollbar">
                    {navItems
                        .filter(item => !item.ownerOnly || establishment?.role === 'owner')
                        .map(item => (
                            <button
                                key={item.id}
                                type="button"
                                onClick={() => navigate(item.id)}
                                className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-bold shrink-0 transition-all ${
                                    section === item.id
                                        ? 'bg-slate-900 text-amber-300 shadow-sm'
                                        : 'bg-amber-50/50 text-slate-700 border border-amber-200/60 hover:bg-amber-100/50'
                                }`}
                            >
                                <span>{item.icon}</span>
                                <span>{item.label}</span>
                                {item.id === 'responses' && alertCount > 0 && (
                                    <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                                )}
                            </button>
                        ))}
                </div>

                <main className="p-6 lg:p-8 max-w-7xl mx-auto w-full">
                    {!establishment ? (
                        <div className="cream-card rounded-2xl p-6 text-xs text-gray-600">Aucun établissement rattaché à ce compte.</div>
                    ) : section === 'dashboard' ? (
                        <DashboardOverview
                            establishment={establishment}
                            questionnaires={questionnaires}
                            onSelectQuestionnaire={selectQuestionnaire}
                            onNavigate={navigate}
                            onToast={showToast}
                        />
                    ) : section === 'questions' ? (
                        <QuestionBuilder
                            establishment={establishment}
                            questionnaires={questionnaires}
                            selectedId={selectedQuestionnaireId}
                            onSelectId={selectQuestionnaire}
                            canWrite={canWrite}
                            isOwner={establishment?.role === 'owner'}
                            onReload={load}
                            onNavigate={navigate}
                            onToast={showToast}
                        />
                    ) : section === 'design' ? (
                        <DesignSettings establishment={establishment} onSaved={() => load()} onToast={showToast} />
                    ) : section === 'channels' ? (
                        <ChannelsView
                            establishment={establishment}
                            questionnaires={questionnaires}
                            selectedId={selectedQuestionnaireId}
                            onSelectId={selectQuestionnaire}
                            onToast={showToast}
                        />
                    ) : section === 'responses' ? (
                        <ResponsesView questionnaires={questionnaires} selectedId={selectedQuestionnaireId} onSelectId={selectQuestionnaire} onToast={showToast} />
                    ) : section === 'clients' ? (
                        <ClientsView establishment={establishment} onToast={showToast} />
                    ) : (
                        <MembersAndAdminView
                            establishment={establishment}
                            devmecaAdmin={session.devmecaAdmin}
                            onReload={() => load()}
                            onToast={showToast}
                        />
                    )}
                </main>
            </div>

            {toast && (
                <div className="fixed bottom-6 right-6 bg-slate-900 border border-amber-400 text-white px-5 py-3 rounded-xl shadow-2xl flex items-center gap-3 z-50 text-xs font-medium">
                    <span className="text-amber-400">✓</span>
                    <span>{toast}</span>
                </div>
            )}
        </div>
    );
}

createRoot(document.getElementById('app')).render(<Workspace />);
