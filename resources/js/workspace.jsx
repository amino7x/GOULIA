import { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './workspace.css';
import SettingsView from './pages/SettingsView';
import RewardsView from './pages/RewardsView';
import ReputationView from './pages/ReputationView';
import CampaignsView from './pages/CampaignsView';
import {
    IconHome,
    IconDocumentList,
    IconPalette,
    IconShareNode,
    IconChatBubble,
    IconUsers,
    IconGear,
    IconStar,
    IconClipboardCheck,
    IconTarget,
    IconQrCode,
    IconLink,
    IconWhatsApp,
    IconMail,
    IconSms,
    IconTablet,
    IconPhone,
    IconBell,
    IconDownload,
    IconSearch,
    IconCalendar,
    IconPrinter,
    IconEye,
    IconSave,
    IconAlertTriangle,
    IconCheck,
    IconCopy,
    IconBuilding,
    IconSmile,
    IconThumbsUp,
    IconCheckSquare,
    IconHash,
    IconTrash,
    IconRefresh,
    IconLock,
    IconCreditCard,
    IconSun,
    IconMoon,
} from './icons';

const QUESTION_TYPES = {
    stars: { label: 'Étoiles', desc: 'Demandez une note de 1 à 5 étoiles', badge: 'Recommandé', icon: '⭐', iconComponent: IconStar },
    emoji: { label: 'Émojis', desc: 'Laissez vos clients exprimer leur humeur', badge: 'Fun', icon: '😊', iconComponent: IconSmile },
    boolean: { label: 'Oui / Non', desc: 'Une réponse simple', badge: 'Rapide', icon: '👍', iconComponent: IconThumbsUp },
    multiple: { label: 'Choix multiple', desc: 'Plusieurs choix possibles', badge: 'Flexible', icon: '☑️', iconComponent: IconCheckSquare },
    text: { label: 'Texte libre', desc: 'Une réponse personnalisée', badge: 'Libre', icon: '💬', iconComponent: IconChatBubble },
    rating: { label: 'Note sur 10', desc: 'Une note de 1 à 10', badge: 'Précis', icon: '🔟', iconComponent: IconHash },
};

const STATUS_LABELS = {
    draft: { label: 'Brouillon', cls: 'badge-gold' },
    published: { label: 'Publié', cls: 'badge-emerald' },
    suspended: { label: 'Suspendu', cls: 'badge-orange' },
    archived: { label: 'Archivé', cls: 'badge-slate' },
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

async function api(path, body, methodOverride = null) {
    const method = methodOverride ?? (body === undefined ? 'GET' : 'POST');
    const response = await fetch('/espace/donnees' + path, {
        method,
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
                        <IconStar className="w-6 h-6 text-amber-400" filled />
                    </div>
                    <h1 className="font-serif-title text-2xl font-bold text-slate-900">
                        Satisfaction<span className="text-amber-500">+</span>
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

/* =========================================================================================
   1. TABLEAU DE BORD (DASHBOARD OVERVIEW) — Matches Screen 1 in Mockup
========================================================================================= */


function DashboardOverview({ establishment, questionnaires, onSelectQuestionnaire, onNavigate, onToast }) {
    const [stats, setStats] = useState(null);
    const [loadingStats, setLoadingStats] = useState(false);
    const [period, setPeriod] = useState('30d');
    const [hoverIndex, setHoverIndex] = useState(null);

    function refreshStats(targetPeriod = period) {
        if (!establishment) return;
        setLoadingStats(true);
        api(`/etablissements/${establishment.id}/statistiques?period=${encodeURIComponent(targetPeriod)}`)
            .then(data => setStats(data))
            .catch(() => {})
            .finally(() => setLoadingStats(false));
    }

    useEffect(() => {
        if (!establishment) return;
        let active = true;
        setLoadingStats(true);
        api(`/etablissements/${establishment.id}/statistiques?period=${encodeURIComponent(period)}`)
            .then(data => { if (active) setStats(data); })
            .catch(() => {})
            .finally(() => { if (active) setLoadingStats(false); });
        return () => { active = false; };
    }, [establishment?.id, period]);

    async function handleFastStatus(submissionId, newStatus) {
        try {
            await api(`/reponses/${submissionId}/statut`, { status: newStatus });
            onToast?.(newStatus === 'resolved' ? 'Avis marqué comme résolu !' : 'Avis marqué comme contacté.');
            refreshStats();
        } catch (err) {
            onToast?.(err.message);
        }
    }

    const chartPoints = useMemo(() => stats?.series ?? [], [stats?.series]);
    const activePoint = hoverIndex != null ? chartPoints[hoverIndex] : chartPoints[chartPoints.length - 1];
    const totalCount = stats?.total_submissions ?? 0;
    const maxBarCount = useMemo(() => Math.max(1, ...chartPoints.map(p => p.count ?? 0)), [chartPoints]);

    const starBreakdown = useMemo(() => stats?.star_breakdown ?? [
        { star: 5, pct: 0, count: 0, color: '#10b981' },
        { star: 4, pct: 0, count: 0, color: '#84cc16' },
        { star: 3, pct: 0, count: 0, color: '#f59e0b' },
        { star: 2, pct: 0, count: 0, color: '#f97316' },
        { star: 1, pct: 0, count: 0, color: '#ef4444' },
    ], [stats?.star_breakdown]);

    const donutSegments = useMemo(() => {
        const circumference = 2 * Math.PI * 44; // ~276.46
        let offset = 0;
        return starBreakdown.map(item => {
            const len = (item.pct / 100) * circumference;
            const seg = { ...item, dash: `${len.toFixed(1)} ${circumference.toFixed(1)}`, offset: (-offset).toFixed(1) };
            offset += len;
            return seg;
        });
    }, [starBreakdown]);

    return (
        <div className="space-y-5">
            {/* Page Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Tableau de bord</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Vue d'ensemble de la satisfaction de {establishment?.name}</p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <div className="flex items-center gap-1.5 bg-white border border-amber-200/80 rounded-full px-3 py-1.5 shadow-2xs text-xs font-semibold text-slate-700">
                        <IconCalendar className="w-3.5 h-3.5 text-amber-600" />
                        <select
                            value={period}
                            onChange={e => setPeriod(e.target.value)}
                            className="bg-transparent border-none text-xs font-semibold text-slate-800 focus:outline-none cursor-pointer"
                        >
                            <option value="7d">7 derniers jours</option>
                            <option value="30d">30 derniers jours</option>
                            <option value="90d">3 derniers mois</option>
                            <option value="year">Cette année</option>
                        </select>
                    </div>

                    <button
                        type="button"
                        onClick={refreshStats}
                        disabled={loadingStats}
                        className="btn-cream-outline px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                        <IconRefresh className={`w-3.5 h-3.5 text-amber-600 ${loadingStats ? 'animate-spin' : ''}`} />
                        <span>{loadingStats ? 'Actualisation...' : 'Rafraîchir'}</span>
                    </button>

                    {establishment && (
                        <a
                            href={`/espace/donnees/etablissements/${establishment.id}/export`}
                            className="btn-gold-main px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5"
                            title="Télécharger l'historique complet en CSV"
                        >
                            <IconDownload className="w-3.5 h-3.5" />
                            <span>Exporter (CSV)</span>
                        </a>
                    )}
                </div>
            </div>

            {/* PREMIÈRE SECTION — 4 KPI Cards (hauteur égale) */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <div className="cream-card p-4 sm:p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-500">Réponses collectées</span>
                        <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200/60 shadow-2xs">
                            <IconUsers className="w-4 h-4 text-amber-600" />
                        </span>
                    </div>
                    <div className="flex items-baseline justify-between mt-3">
                        <span className="font-serif-title text-3xl font-bold text-slate-900 tracking-tight">
                            {stats?.total_submissions ?? '—'}
                        </span>
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold badge-emerald">
                            Total
                        </span>
                    </div>
                </div>

                <div className="cream-card p-4 sm:p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-500">Satisfaction moyenne</span>
                        <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-600 flex items-center justify-center border border-amber-200/60 shadow-2xs">
                            <IconStar className="w-4 h-4 text-amber-600" filled />
                        </span>
                    </div>
                    <div className="flex items-baseline justify-between mt-3">
                        <div className="flex items-baseline gap-1.5">
                            <span className="font-serif-title text-3xl font-bold text-amber-600 tracking-tight">
                                {stats?.avg_5 != null ? stats.avg_5 : '—'}
                            </span>
                            <span className="text-sm font-bold text-gray-400">/ 5</span>
                        </div>
                        <div className="flex items-center text-amber-500 gap-0.5">
                            {[1, 2, 3, 4, 5].map(n => (
                                <IconStar key={n} className="w-3 h-3 text-amber-400" filled={stats?.avg_5 != null ? n <= Math.round(stats.avg_5) : false} />
                            ))}
                        </div>
                    </div>
                </div>

                <div className="cream-card p-4 sm:p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-500">Note moyenne</span>
                        <span className="w-8 h-8 rounded-xl bg-amber-50 text-amber-700 flex items-center justify-center border border-amber-200/60 shadow-2xs">
                            <IconClipboardCheck className="w-4 h-4 text-amber-600" />
                        </span>
                    </div>
                    <div className="flex items-baseline justify-between mt-3">
                        <div className="flex items-baseline gap-1.5">
                            <span className="font-serif-title text-3xl font-bold text-slate-900 tracking-tight">
                                {stats?.avg_10 != null ? stats.avg_10 : '—'}
                            </span>
                            <span className="text-sm font-bold text-gray-400">/ 10</span>
                        </div>
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold badge-gold">
                            NPS
                        </span>
                    </div>
                </div>

                <div className="cream-card p-4 sm:p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between">
                        <span className="text-xs font-semibold text-gray-500">Taux de recommandation</span>
                        <span className="w-8 h-8 rounded-xl bg-amber-50 text-emerald-600 flex items-center justify-center border border-amber-200/60 shadow-2xs">
                            <IconTarget className="w-4 h-4 text-emerald-600" />
                        </span>
                    </div>
                    <div className="flex items-baseline justify-between mt-3">
                        <span className="font-serif-title text-3xl font-bold text-emerald-600 tracking-tight">
                            {stats?.recommend_rate != null ? `${stats.recommend_rate}%` : '—'}
                        </span>
                        <span className="inline-flex items-center gap-0.5 px-2 py-0.5 rounded-full text-[11px] font-bold badge-emerald">
                            Oui
                        </span>
                    </div>
                </div>
            </div>

            {/* DEUXIÈME SECTION — Analytics (50% / 25% / 25%) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                {/* Zone 1 (50%): Évolution de la satisfaction */}
                <div className="lg:col-span-6 cream-card p-4 sm:p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-2">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900">Évolution de la satisfaction</h2>
                        <div className="flex items-center gap-3 text-[11px]">
                            <span className="flex items-center gap-1.5 text-slate-700 font-semibold">
                                <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                                Satisfaction (5★)
                            </span>
                            <span className="flex items-center gap-1.5 text-gray-500 font-semibold">
                                <span className="w-2.5 h-2.5 rounded-sm bg-amber-200" />
                                Réponses
                            </span>
                        </div>
                    </div>

                    <div className="relative pt-2 pb-1">
                        {chartPoints.length === 0 ? (
                            <div className="h-44 flex items-center justify-center text-xs text-gray-400 text-center px-4">
                                Pas encore assez de données sur cette période pour tracer la courbe.
                            </div>
                        ) : (
                            <>
                                {activePoint && (
                                    <div className="absolute top-2 left-1/2 -translate-x-1/2 bg-slate-900/90 text-white px-3 py-1.5 rounded-xl shadow-lg text-[11px] flex items-center gap-3 backdrop-blur-sm border border-amber-400/30 z-10 pointer-events-none">
                                        <span className="text-gray-300 font-medium">{activePoint.date}</span>
                                        {activePoint.avg != null && <span className="text-amber-400 font-bold">★ {activePoint.avg} / 5</span>}
                                        <span className="text-emerald-400 font-bold">{activePoint.count} réponses</span>
                                    </div>
                                )}

                                <svg viewBox="0 0 520 180" className="w-full h-44 overflow-visible">
                                    <defs>
                                        <linearGradient id="satisfactionAreaGrad" x1="0" y1="0" x2="0" y2="1">
                                            <stop offset="0%" stopColor="#c9a45c" stopOpacity="0.25" />
                                            <stop offset="100%" stopColor="#c9a45c" stopOpacity="0.01" />
                                        </linearGradient>
                                    </defs>

                                    {[
                                        { y: 20, label: '5.0' },
                                        { y: 60, label: '4.0' },
                                        { y: 100, label: '3.0' },
                                        { y: 140, label: '1.0' },
                                    ].map(g => (
                                        <g key={g.label}>
                                            <line x1="30" y1={g.y} x2="510" y2={g.y} stroke="#efe6d2" strokeDasharray="3 3" />
                                            <text x="5" y={g.y + 4} fontSize="9" fill="#94a3b8" fontFamily="sans-serif">{g.label}</text>
                                        </g>
                                    ))}

                                    {chartPoints.map((pt, i) => {
                                        const step = chartPoints.length > 1 ? 440 / (chartPoints.length - 1) : 0;
                                        const x = chartPoints.length > 1 ? 45 + i * step : 265;
                                        const barH = Math.max(4, (pt.count / maxBarCount) * 55);
                                        return (
                                            <rect
                                                key={`bar-${i}`}
                                                x={x - 8}
                                                y={145 - barH}
                                                width="16"
                                                height={barH}
                                                rx="3"
                                                fill="#f3ead7"
                                                opacity="0.85"
                                            />
                                        );
                                    })}

                                    {(() => {
                                        const rated = chartPoints
                                            .map((pt, i) => {
                                                if (pt.avg == null) return null;
                                                const step = chartPoints.length > 1 ? 440 / (chartPoints.length - 1) : 0;
                                                const x = chartPoints.length > 1 ? 45 + i * step : 265;
                                                const y = 140 - ((Math.max(1, Math.min(5, pt.avg)) - 1) / 4) * 120;
                                                return { x, y };
                                            })
                                            .filter(Boolean);
                                        if (rated.length < 2) return null;
                                        const lineD = rated.map((p, idx) => `${idx === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(' ');
                                        const areaD = `${lineD} L ${rated[rated.length - 1].x.toFixed(1)} 145 L ${rated[0].x.toFixed(1)} 145 Z`;
                                        return (
                                            <>
                                                <path d={areaD} fill="url(#satisfactionAreaGrad)" />
                                                <path d={lineD} fill="none" stroke="#c9a45c" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
                                            </>
                                        );
                                    })()}

                                    {chartPoints.map((pt, i) => {
                                        const step = chartPoints.length > 1 ? 440 / (chartPoints.length - 1) : 0;
                                        const x = chartPoints.length > 1 ? 45 + i * step : 265;
                                        const y = pt.avg != null ? 140 - ((Math.max(1, Math.min(5, pt.avg)) - 1) / 4) * 120 : 135;
                                        const isHovered = hoverIndex === i;
                                        return (
                                            <g key={`pt-${i}`} onMouseEnter={() => setHoverIndex(i)} className="cursor-pointer">
                                                <circle cx={x} cy={y} r={isHovered ? 6 : 4} fill={isHovered ? '#9c7a32' : '#ffffff'} stroke="#c9a45c" strokeWidth="2.5" />
                                                <text x={x} y="165" fontSize="9" textAnchor="middle" fill="#64748b" fontWeight="500">
                                                    {pt.label}
                                                </text>
                                            </g>
                                        );
                                    })}
                                </svg>
                            </>
                        )}
                    </div>
                </div>

                {/* Zone 2 (25%): Répartition des avis */}
                <div className="lg:col-span-3 cream-card p-4 sm:p-5 flex flex-col justify-between">
                    <h2 className="font-serif-title text-sm font-bold text-slate-900 mb-2">Répartition des avis</h2>

                    <div className="flex items-center justify-center my-1 relative">
                        <svg viewBox="0 0 120 120" className="w-28 h-28 transform -rotate-90">
                            <circle cx="60" cy="60" r="44" fill="none" stroke="#f3ead7" strokeWidth="14" />
                            {donutSegments.map(seg => seg.pct > 0 && (
                                <circle
                                    key={seg.star}
                                    cx="60"
                                    cy="60"
                                    r="44"
                                    fill="none"
                                    stroke={seg.color}
                                    strokeWidth="14"
                                    strokeDasharray={seg.dash}
                                    strokeDashoffset={seg.offset}
                                />
                            ))}
                        </svg>
                        <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                            <span className="font-serif-title text-xl font-bold text-slate-900 leading-none">
                                {totalCount}
                            </span>
                            <span className="text-[10px] text-gray-500 font-medium">avis</span>
                        </div>
                    </div>

                    <div className="space-y-1.5 text-xs pt-1">
                        {starBreakdown.map(item => (
                            <div key={item.star} className="flex items-center gap-2">
                                <span className="font-bold text-slate-700 text-[11px] w-6 shrink-0">{item.star} ★</span>
                                <div className="flex-1 bg-amber-50 h-2 rounded-full overflow-hidden border border-amber-200/50">
                                    <div className="h-full rounded-full transition-all duration-500" style={{ width: `${item.pct}%`, backgroundColor: item.color }} />
                                </div>
                                <span className="font-semibold text-gray-600 text-[11px] w-8 text-right shrink-0">{item.pct}%</span>
                            </div>
                        ))}
                    </div>
                </div>

                {/* Zone 3 (25%): Questionnaires */}
                <div className="lg:col-span-3 cream-card p-4 sm:p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-2">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900">Questionnaires ({questionnaires.length})</h2>
                        <button
                            type="button"
                            onClick={() => onNavigate('questions')}
                            className="text-[11px] font-bold text-amber-700 hover:text-amber-800 hover:underline cursor-pointer flex items-center gap-0.5"
                        >
                            <span>Voir tout</span>
                            <span>→</span>
                        </button>
                    </div>

                    <div className="space-y-2 flex-1">
                        {questionnaires.length === 0 ? (
                            <p className="text-xs text-gray-500 py-6 text-center">Aucun questionnaire créé.</p>
                        ) : (
                            questionnaires.slice(0, 4).map(q => (
                                <div
                                    key={q.id}
                                    onClick={() => { onSelectQuestionnaire(q.id); onNavigate('questions', q.id); }}
                                    className="p-2.5 rounded-xl bg-amber-50/40 border border-amber-200/70 hover:bg-amber-100/50 transition-colors cursor-pointer flex items-center justify-between gap-2"
                                >
                                    <div className="min-w-0 flex items-center gap-2">
                                        <IconDocumentList className="w-4 h-4 text-amber-600 shrink-0" />
                                        <div className="truncate">
                                            <p className="text-xs font-bold text-slate-900 truncate">{q.draft_title ?? q.title}</p>
                                            <span className={`inline-block text-[9px] font-bold px-1.5 py-0.5 rounded-full ${STATUS_LABELS[q.status]?.cls ?? 'badge-slate'}`}>
                                                {STATUS_LABELS[q.status]?.label ?? q.status}
                                            </span>
                                        </div>
                                    </div>
                                    <span className="text-[11px] text-gray-500 font-semibold shrink-0">
                                        {q.responses_count ?? 0} rép.
                                    </span>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>

            {/* TROISIÈME SECTION — Activité (Avis critiques & Derniers commentaires) */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {/* Col 1: Avis critiques */}
                <div className="cream-card p-4 sm:p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-3">
                        <div className="flex items-center gap-2">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900">Avis critiques à traiter</h2>
                            {stats?.pending_critical_count > 0 && (
                                <span className="px-2 py-0.5 rounded-full badge-rose text-[10px] font-bold">
                                    {stats.pending_critical_count}
                                </span>
                            )}
                        </div>
                        <button
                            type="button"
                            onClick={() => onNavigate('responses')}
                            className="text-[11px] font-bold text-amber-700 hover:text-amber-800 hover:underline cursor-pointer"
                        >
                            Voir tous les avis →
                        </button>
                    </div>

                    {!stats?.pending_critical?.length ? (
                        <div className="text-center py-6 text-xs text-gray-500 space-y-1">
                            <IconCheck className="w-6 h-6 text-emerald-600 mx-auto" />
                            <p className="font-semibold text-slate-800">Aucun avis critique en attente</p>
                            <p className="text-[11px] text-gray-400">Tous vos retours sensibles ont été pris en charge.</p>
                        </div>
                    ) : (
                        <div className="space-y-2.5">
                            {stats.pending_critical.slice(0, 3).map(item => (
                                <div key={item.id} className="p-3 rounded-xl bg-rose-50/70 border border-rose-200/80 space-y-2 text-xs">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="w-6 h-6 rounded-full bg-rose-600 text-white font-bold flex items-center justify-center text-[10px] shrink-0">
                                                {item.author.slice(0, 2).toUpperCase()}
                                            </span>
                                            <span className="font-bold text-slate-900 truncate">{item.author}</span>
                                        </div>
                                        <span className="text-[10px] text-gray-500 shrink-0">{item.date}</span>
                                    </div>
                                    {item.comment && (
                                        <p className="text-slate-700 italic text-[11px] bg-white/80 p-2 rounded-lg border border-rose-100 line-clamp-2">
                                            « {item.comment} »
                                        </p>
                                    )}
                                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-rose-100">
                                        {item.phone && (
                                            <a
                                                href={`tel:${item.phone}`}
                                                className="px-2.5 py-1 rounded-full bg-slate-900 text-white font-bold text-[10px] hover:bg-slate-800 inline-flex items-center gap-1"
                                            >
                                                <IconPhone className="w-3 h-3" />
                                                <span>Appeler</span>
                                            </a>
                                        )}
                                        {item.email && (
                                            <a
                                                href={`mailto:${item.email}`}
                                                className="px-2.5 py-1 rounded-full bg-white text-slate-800 font-bold text-[10px] hover:bg-slate-100 border border-slate-200 inline-flex items-center gap-1"
                                            >
                                                <IconMail className="w-3 h-3" />
                                                <span>Email</span>
                                            </a>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => handleFastStatus(item.id, 'contacted')}
                                            className="px-2.5 py-1 rounded-full bg-amber-100 text-amber-900 font-bold text-[10px] hover:bg-amber-200 cursor-pointer ml-auto"
                                        >
                                            Contacté
                                        </button>
                                        <button
                                            type="button"
                                            onClick={() => handleFastStatus(item.id, 'resolved')}
                                            className="px-2.5 py-1 rounded-full bg-emerald-100 text-emerald-900 font-bold text-[10px] hover:bg-emerald-200 cursor-pointer"
                                        >
                                            ✓ Résolu
                                        </button>
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                {/* Col 2: Derniers commentaires */}
                <div className="cream-card p-4 sm:p-5 flex flex-col justify-between">
                    <div className="flex items-center justify-between mb-3">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900">Derniers commentaires</h2>
                        <button
                            type="button"
                            onClick={() => onNavigate('responses')}
                            className="text-[11px] font-bold text-amber-700 hover:text-amber-800 hover:underline cursor-pointer flex items-center gap-0.5"
                        >
                            <span>Voir tout</span>
                            <span>→</span>
                        </button>
                    </div>

                    {!stats?.recent_comments?.length ? (
                        <p className="text-xs text-gray-500 py-8 text-center">Aucun commentaire enregistré pour le moment.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {stats.recent_comments.slice(0, 4).map(c => (
                                <div key={c.id} className="p-3 rounded-xl bg-amber-50/40 border border-amber-200/60 text-xs space-y-1">
                                    <div className="flex items-center justify-between">
                                        <div className="flex items-center gap-2 min-w-0">
                                            <span className="w-6 h-6 rounded-full bg-slate-900 text-amber-300 font-bold flex items-center justify-center text-[10px] shrink-0">
                                                {c.author.slice(0, 2).toUpperCase()}
                                            </span>
                                            <span className="font-bold text-slate-900 truncate">{c.author}</span>
                                        </div>
                                        <span className="text-[10px] text-gray-400 shrink-0">{c.date}</span>
                                    </div>
                                    <p className="text-slate-700 italic text-[11px] line-clamp-2">« {c.text} »</p>
                                </div>
                            ))}
                        </div>
                    )}
                </div>
            </div>

            {/* QUATRIÈME SECTION V2 — Analyse Thématique, Sources & SLA */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
                <div className="lg:col-span-6 cream-card p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900">Thèmes récurrents (Analyse auto)</h2>
                        {stats?.avg_resolution_hours != null && (
                            <span className="badge-gold px-2.5 py-0.5 rounded-full text-[10px] font-bold">
                                SLA moyen : {stats.avg_resolution_hours}h
                            </span>
                        )}
                    </div>
                    {!stats?.themes?.length ? (
                        <p className="text-xs text-gray-400 py-4 text-center">Les thèmes (Accueil, Service, Propreté, Rapidité...) apparaîtront dès réception de commentaires.</p>
                    ) : (
                        <div className="flex flex-wrap gap-2">
                            {stats.themes.map(th => (
                                <div key={th.tag} className="px-3 py-1.5 rounded-xl bg-white border border-amber-200/80 text-xs flex items-center gap-2">
                                    <span className="font-bold text-slate-900">{th.tag}</span>
                                    <span className="text-[10px] text-gray-500">({th.count})</span>
                                    <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${th.positive_rate >= 60 ? 'badge-emerald' : 'badge-rose'}`}>
                                        {th.positive_rate}% +
                                    </span>
                                </div>
                            ))}
                        </div>
                    )}
                </div>

                <div className="lg:col-span-6 cream-card p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900">Performance par Source / Zone</h2>
                        <button type="button" onClick={() => onNavigate('channels')} className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer">
                            Gérer les QR zones →
                        </button>
                    </div>
                    {!stats?.top_sources?.length ? (
                        <p className="text-xs text-gray-400 py-4 text-center">Créez des QR Codes traqués par table, chambre ou collaborateur dans « Choisir les canaux ».</p>
                    ) : (
                        <div className="space-y-2">
                            {stats.top_sources.map(src => (
                                <div key={src.source} className="flex items-center justify-between p-2.5 rounded-xl bg-amber-50/40 border border-amber-200/70 text-xs">
                                    <span className="font-bold text-slate-900 font-mono">{src.source}</span>
                                    <div className="flex items-center gap-2">
                                        <span className="text-gray-600">{src.count} avis</span>
                                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${src.positive_rate >= 60 ? 'badge-emerald' : 'badge-rose'}`}>
                                            {src.positive_rate}% positifs
                                        </span>
                                    </div>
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
        <div className="space-y-4 w-full">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="font-serif-title text-xl sm:text-2xl font-bold text-slate-900">Ajouter une question</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Créez une question personnalisée avec aperçu en direct</p>
                </div>
                <button type="button" onClick={onCancel} className="btn-cream-outline px-4 py-1.5 rounded-full text-xs font-bold cursor-pointer">
                    ‹ Retour à la liste
                </button>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Col 1: Type selector */}
                <div className="lg:col-span-5 cream-card rounded-xl p-4 space-y-2.5">
                    <h3 className="font-serif-title text-sm font-bold text-slate-900">Choisir un type</h3>
                    <div className="space-y-1.5">
                        {Object.entries(QUESTION_TYPES).map(([key, meta]) => (
                            <button
                                key={key}
                                type="button"
                                onClick={() => setType(key)}
                                className={`w-full text-left rounded-xl p-2.5 flex items-start justify-between border transition-all cursor-pointer ${
                                    type === key
                                        ? 'border-2 border-amber-500 bg-amber-50/60 shadow-xs'
                                        : 'border-amber-200/50 bg-white hover:border-amber-400'
                                }`}
                            >
                                <div className="flex items-start gap-2">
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

                    <div className="pt-2.5 border-t border-amber-900/10">
                        <label className="block text-xs font-bold text-slate-900 mb-1">Modèles prêts à l'emploi</label>
                        <select
                            defaultValue=""
                            onChange={e => applyTemplate(e.target.value)}
                            className="w-full bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs font-semibold"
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
                <div className="lg:col-span-4 cream-card rounded-xl p-4 space-y-3">
                    <h3 className="font-serif-title text-sm font-bold text-slate-900">Configurer votre question</h3>
                    <div>
                        <label className="block text-xs font-bold text-slate-800 mb-1">Question *</label>
                        <input
                            type="text"
                            maxLength={200}
                            value={title}
                            onChange={e => setTitle(e.target.value)}
                            className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                        />
                        <p className="text-right text-[10px] text-gray-400 mt-0.5">{title.length} / 200</p>
                    </div>

                    {type === 'multiple' && (
                        <div className="space-y-1.5">
                            <label className="block text-xs font-bold text-slate-800">Options (2 à 15)</label>
                            {choices.map((c, idx) => (
                                <div key={idx} className="flex items-center gap-1.5">
                                    <input
                                        type="text"
                                        maxLength={120}
                                        value={c}
                                        onChange={e => setChoices(choices.map((item, i) => (i === idx ? e.target.value : item)))}
                                        className="flex-1 bg-white border border-amber-200 rounded-lg px-2.5 py-1 text-xs"
                                    />
                                    {choices.length > 2 && (
                                        <button
                                            type="button"
                                            onClick={() => setChoices(choices.filter((_, i) => i !== idx))}
                                            className="text-rose-500 text-xs font-bold px-1.5 cursor-pointer"
                                        >
                                            <IconTrash className="w-3.5 h-3.5" />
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

                    <div className="pt-2.5 border-t border-amber-900/10 space-y-2 text-xs">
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
                <div className="lg:col-span-3 space-y-2.5">
                    <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><IconEye className="w-3.5 h-3.5" /> Aperçu</p>
                    <div className="bg-linear-to-b from-amber-50 to-amber-100/40 border border-amber-200 rounded-xl p-4 text-center space-y-3">
                        <h4 className="font-serif-title text-xs font-bold text-slate-900">{title || 'Votre question ici...'}</h4>
                        {type === 'stars' && <div className="flex justify-center gap-1 text-amber-500">{[1, 2, 3, 4, 5].map(n => <IconStar key={n} className="w-5 h-5" filled />)}</div>}
                        {type === 'emoji' && <div className="flex justify-center gap-1.5 text-amber-600">{[1, 2, 3, 4, 5].map(n => <IconSmile key={n} className="w-5 h-5" />)}</div>}
                        {type === 'boolean' && (
                            <div className="flex justify-center gap-2 text-xs font-bold">
                                <span className="px-2.5 py-1 rounded-lg bg-emerald-500 text-white inline-flex items-center gap-1"><IconThumbsUp className="w-3 h-3" /> Oui</span>
                                <span className="px-2.5 py-1 rounded-lg bg-rose-500 text-white inline-flex items-center gap-1"><IconThumbsUp className="w-3 h-3 rotate-180" /> Non</span>
                            </div>
                        )}
                        {type === 'multiple' && (
                            <div className="space-y-1 text-left text-[11px]">
                                {choices.map((c, i) => (
                                    <div key={i} className="bg-white border border-amber-200 px-2 py-1 rounded-md flex items-center gap-1.5"><IconCheckSquare className="w-3 h-3 text-amber-600" /> {c}</div>
                                ))}
                            </div>
                        )}
                        {type === 'text' && (
                            <div className="bg-white border border-amber-200 rounded-lg p-2 text-left text-[10px] text-gray-400 italic">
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

                    <button type="button" onClick={submit} className="w-full btn-gold-main py-2.5 rounded-full text-xs font-bold cursor-pointer">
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
                ...(q.condition?.question_id ? { condition: q.condition } : {}),
                ...(q.translations ? { translations: q.translations } : {}),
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

    function moveQuestion(index, direction) {
        const target = index + direction;
        if (target < 0 || target >= questions.length) return;
        setQuestions(prev => {
            const next = [...prev];
            const [moved] = next.splice(index, 1);
            next.splice(target, 0, moved);
            return next;
        });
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
        <div className="space-y-4">
            {/* Header with Title and Unified Action Buttons */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Gestion du Questionnaire</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Créez et personnalisez les questions de votre questionnaire</p>
                </div>

                {detail && (
                    <div className="flex flex-wrap items-center gap-2">
                        <a
                            href={`/espace/donnees/questionnaires/${detail.id}/apercu`}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-cream-outline px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5"
                        >
                            <IconEye className="w-3.5 h-3.5 text-amber-600" />
                            <span>Aperçu</span>
                        </a>
                        {canWrite && (
                            <>
                                <button
                                    type="button"
                                    onClick={saveDraft}
                                    disabled={busy}
                                    className="btn-cream-outline px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer flex items-center gap-1.5"
                                    title="Enregistrer le brouillon"
                                >
                                    <IconSave className="w-3.5 h-3.5 text-amber-600" />
                                    <span>Sauvegarder</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={() => changeStatus('published')}
                                    disabled={busy}
                                    className="btn-gold-main px-4 py-1.5 rounded-full text-xs font-bold cursor-pointer flex items-center gap-1.5"
                                    title="Publier les questions"
                                >
                                    <IconCheck className="w-3.5 h-3.5" />
                                    <span>Publier</span>
                                </button>
                                <button
                                    type="button"
                                    onClick={duplicateCurrent}
                                    disabled={busy}
                                    className="btn-cream-outline px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer flex items-center gap-1.5"
                                    title="Dupliquer"
                                >
                                    <IconCopy className="w-3.5 h-3.5 text-amber-600" />
                                    <span>Dupliquer</span>
                                </button>
                            </>
                        )}
                    </div>
                )}
            </div>

            {/* Top Toolbar: Questionnaire Selector + Title + Creation */}
            <div className="cream-card p-3 sm:p-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 flex-wrap flex-1">
                    <span className="font-bold text-slate-800 shrink-0">Questionnaire :</span>
                    <select
                        value={selectedId ?? ''}
                        onChange={e => onSelectId(Number(e.target.value) || null)}
                        className="bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-amber-500 cursor-pointer"
                    >
                        {questionnaires.length === 0 && <option value="">Aucun questionnaire</option>}
                        {questionnaires.map(q => (
                            <option key={q.id} value={q.id}>
                                {q.draft_title ?? q.title} ({STATUS_LABELS[q.status]?.label ?? q.status})
                            </option>
                        ))}
                    </select>

                    {detail && (
                        <span className={`text-[10px] font-bold px-2.5 py-0.5 rounded-full ${STATUS_LABELS[detail.status]?.cls ?? 'badge-slate'}`}>
                            {STATUS_LABELS[detail.status]?.label ?? detail.status}
                        </span>
                    )}

                    {detail && (
                        <div className="flex items-center gap-1.5 flex-1 min-w-48">
                            <span className="font-bold text-slate-700 shrink-0">Titre :</span>
                            <input
                                type="text"
                                value={title}
                                disabled={!canWrite}
                                maxLength={160}
                                onChange={e => setTitle(e.target.value)}
                                className="flex-1 bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-amber-500"
                            />
                        </div>
                    )}
                </div>

                {canWrite && (
                    <form onSubmit={createQuestionnaire} className="flex items-center gap-1.5 shrink-0">
                        <input
                            type="text"
                            value={newTitle}
                            onChange={e => setNewTitle(e.target.value)}
                            placeholder="Nouveau questionnaire..."
                            maxLength={160}
                            className="bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs w-44 focus:outline-none focus:border-amber-500"
                        />
                        <button type="submit" disabled={busy} className="btn-gold-main px-3.5 py-1.5 rounded-full text-xs font-bold cursor-pointer">
                            + Créer
                        </button>
                    </form>
                )}
            </div>

            {/* Two-Column Editor Layout (42% Left / 58% Right) */}
            {detail && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {/* Colonne gauche (42%): Liste des questions */}
                    <div className="lg:col-span-5 cream-card p-4 space-y-3">
                        <div className="flex items-center justify-between pb-2 border-b border-amber-900/10">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900">
                                Liste des questions ({questions.length})
                            </h2>
                            {canWrite && (
                                <button
                                    type="button"
                                    onClick={() => setWizardOpen(true)}
                                    className="btn-gold-main px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer flex items-center gap-1"
                                >
                                    <span>+ Ajouter une question</span>
                                </button>
                            )}
                        </div>

                        <div className="space-y-2">
                            {questions.map((q, idx) => {
                                const meta = QUESTION_TYPES[q.type] ?? QUESTION_TYPES.text;
                                const isSelected = q.id === activeQId;
                                const TypeIcon = meta.iconComponent ?? IconDocumentList;

                                return (
                                    <div
                                        key={q.id}
                                        onClick={() => setActiveQId(q.id)}
                                        className={`rounded-xl p-3 border transition-all cursor-pointer flex items-center justify-between gap-2.5 ${
                                            isSelected ? 'question-card-selected' : 'bg-white border-amber-200/60 hover:border-amber-400'
                                        }`}
                                    >
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <span className="w-6 h-6 rounded-lg bg-amber-100/70 text-amber-900 font-bold text-xs flex items-center justify-center shrink-0 border border-amber-200/80">
                                                {idx + 1}
                                            </span>
                                            <div className="min-w-0">
                                                <p className="text-xs font-bold text-slate-900 truncate">
                                                    {q.title || 'Sans titre'}
                                                </p>
                                                <span className="text-[10px] text-gray-500 font-medium">
                                                    {meta.label}
                                                </span>
                                            </div>
                                        </div>

                                        <div className="flex items-center gap-1.5 shrink-0">
                                            <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                                                <TypeIcon className="w-3 h-3 text-amber-600" />
                                                <span className="hidden sm:inline">{meta.label}</span>
                                            </span>
                                            {canWrite && (
                                                <div className="flex items-center gap-0.5 text-gray-400" onClick={e => e.stopPropagation()}>
                                                    <button
                                                        type="button"
                                                        disabled={idx === 0}
                                                        onClick={() => moveQuestion(idx, -1)}
                                                        className="hover:text-slate-900 disabled:opacity-20 px-1 cursor-pointer font-bold"
                                                        title="Monter"
                                                    >
                                                        ▲
                                                    </button>
                                                    <button
                                                        type="button"
                                                        disabled={idx === questions.length - 1}
                                                        onClick={() => moveQuestion(idx, 1)}
                                                        className="hover:text-slate-900 disabled:opacity-20 px-1 cursor-pointer font-bold"
                                                        title="Descendre"
                                                    >
                                                        ▼
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => duplicateQuestion(q)}
                                                        className="hover:text-amber-600 px-1 cursor-pointer"
                                                        title="Dupliquer"
                                                    >
                                                        <IconCopy className="w-3.5 h-3.5" />
                                                    </button>
                                                    <button
                                                        type="button"
                                                        onClick={() => deleteQuestion(q.id)}
                                                        className="text-rose-500 hover:text-rose-700 px-1 cursor-pointer"
                                                        title="Supprimer"
                                                    >
                                                        <IconTrash className="w-3.5 h-3.5" />
                                                    </button>
                                                </div>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        {canWrite && (detail.status === 'published' || detail.status !== 'archived') && (
                            <div className="pt-2 border-t border-amber-900/10 flex items-center justify-end gap-2">
                                {detail.status === 'published' && (
                                    <button type="button" onClick={() => changeStatus('suspended')} disabled={busy} className="btn-cream-outline px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer">
                                        Suspendre
                                    </button>
                                )}
                                {detail.status !== 'archived' && (
                                    <button type="button" onClick={() => changeStatus('archived')} disabled={busy} className="btn-cream-outline px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer">
                                        Archiver
                                    </button>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Colonne droite (58%): Éditeur de la question */}
                    <div className="lg:col-span-7 cream-card p-4 sm:p-5">
                        {activeQuestion ? (
                            <div className="space-y-4">
                                <div className="border-b border-amber-900/10 pb-2.5 flex items-center justify-between">
                                    <h3 className="font-serif-title text-base font-bold text-slate-900">Modifier la question</h3>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-800 mb-1">Type de question *</label>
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
                                        className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                                    >
                                        {Object.entries(QUESTION_TYPES).map(([k, m]) => (
                                            <option key={k} value={k}>{m.label}</option>
                                        ))}
                                    </select>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-800 mb-1">Question *</label>
                                    <input
                                        type="text"
                                        disabled={!canWrite}
                                        maxLength={200}
                                        value={activeQuestion.title}
                                        onChange={e => updateQuestion(activeQuestion.id, { title: e.target.value })}
                                        className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                                    />
                                    <p className="text-right text-[10px] text-gray-400 mt-0.5">{activeQuestion.title.length} / 200</p>
                                </div>

                                <div>
                                    <label className="block text-xs font-bold text-slate-800 mb-1">Description (optionnelle)</label>
                                    <textarea
                                        rows={2}
                                        disabled={!canWrite}
                                        maxLength={500}
                                        value={activeQuestion.description ?? ''}
                                        onChange={e => updateQuestion(activeQuestion.id, { description: e.target.value })}
                                        placeholder="Ajoutez une description si nécessaire..."
                                        className="w-full bg-white border border-amber-200 rounded-xl p-3 text-xs resize-none focus:outline-none focus:border-amber-500"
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
                                                    className="flex-1 bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs focus:outline-none focus:border-amber-500"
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

                                <div className="pt-3 border-t border-amber-900/10 space-y-2.5 text-xs">
                                    <label className="flex items-center justify-between cursor-pointer">
                                        <span className="text-gray-700 font-medium">Question obligatoire</span>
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
                                            <span className="text-gray-700 font-medium">Afficher un commentaire</span>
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

                                {/* V2: Logique conditionnelle & Traductions EN/AR */}
                                <div className="pt-3 border-t border-amber-900/10 space-y-3 text-xs">
                                    <div className="space-y-1.5">
                                        <label className="block font-bold text-slate-800">Logique conditionnelle (optionnel)</label>
                                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                            <select
                                                disabled={!canWrite}
                                                value={activeQuestion.condition?.question_id ?? ''}
                                                onChange={e => {
                                                    const qId = e.target.value;
                                                    updateQuestion(activeQuestion.id, {
                                                        condition: qId ? { question_id: qId, operator: activeQuestion.condition?.operator ?? 'lte', value: activeQuestion.condition?.value ?? '3' } : null,
                                                    });
                                                }}
                                                className="bg-white border border-amber-200 rounded-xl px-2.5 py-1.5 text-[11px]"
                                            >
                                                <option value="">Toujours afficher</option>
                                                {questions.filter(other => other.id !== activeQuestion.id).map((other, i) => (
                                                    <option key={other.id} value={other.id}>Si Q{i + 1}: {other.title.slice(0, 22)}</option>
                                                ))}
                                            </select>
                                            {activeQuestion.condition?.question_id && (
                                                <>
                                                    <select
                                                        disabled={!canWrite}
                                                        value={activeQuestion.condition.operator}
                                                        onChange={e => updateQuestion(activeQuestion.id, { condition: { ...activeQuestion.condition, operator: e.target.value } })}
                                                        className="bg-white border border-amber-200 rounded-xl px-2.5 py-1.5 text-[11px]"
                                                    >
                                                        <option value="lte">≤ (inférieur ou égal)</option>
                                                        <option value="gte">≥ (supérieur ou égal)</option>
                                                        <option value="eq">= (égal à)</option>
                                                    </select>
                                                    <input
                                                        type="text"
                                                        disabled={!canWrite}
                                                        value={activeQuestion.condition.value ?? ''}
                                                        onChange={e => updateQuestion(activeQuestion.id, { condition: { ...activeQuestion.condition, value: e.target.value } })}
                                                        placeholder="Ex: 3 ou no"
                                                        className="bg-white border border-amber-200 rounded-xl px-2.5 py-1.5 text-[11px]"
                                                    />
                                                </>
                                            )}
                                        </div>
                                    </div>

                                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">Traduction Anglais (EN)</label>
                                            <input
                                                type="text"
                                                disabled={!canWrite}
                                                value={activeQuestion.translations?.en?.title ?? ''}
                                                onChange={e => updateQuestion(activeQuestion.id, {
                                                    translations: {
                                                        ...(activeQuestion.translations ?? {}),
                                                        en: { ...(activeQuestion.translations?.en ?? {}), title: e.target.value },
                                                    },
                                                })}
                                                placeholder="English question title..."
                                                className="w-full bg-white border border-amber-200 rounded-xl px-2.5 py-1.5 text-[11px]"
                                            />
                                        </div>
                                        <div>
                                            <label className="block text-[11px] font-bold text-slate-700 mb-1">Traduction Arabe (AR)</label>
                                            <input
                                                type="text"
                                                dir="rtl"
                                                disabled={!canWrite}
                                                value={activeQuestion.translations?.ar?.title ?? ''}
                                                onChange={e => updateQuestion(activeQuestion.id, {
                                                    translations: {
                                                        ...(activeQuestion.translations ?? {}),
                                                        ar: { ...(activeQuestion.translations?.ar ?? {}), title: e.target.value },
                                                    },
                                                })}
                                                placeholder="عنوان السؤال بالعربية..."
                                                className="w-full bg-white border border-amber-200 rounded-xl px-2.5 py-1.5 text-[11px]"
                                            />
                                        </div>
                                    </div>
                                </div>
                            </div>
                        ) : (
                            <p className="text-xs text-gray-500">Sélectionnez une question pour la modifier.</p>
                        )}
                    </div>
                </div>
            )}
        </div>
    );
}


function DesignSettings({ establishment, onSaved, onToast }) {
    const [form, setForm] = useState(null);
    const [initialForm, setInitialForm] = useState(null);
    const [activeTab, setActiveTab] = useState('identity');
    const [previewDevice, setPreviewDevice] = useState('desktop');
    const [swatches, setSwatches] = useState([]);
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!establishment) return;
        let active = true;
        api(`/etablissements/${establishment.id}/parametres`)
            .then(data => {
                if (!active) return;
                const logoUrl = data.settings?.logo_url ?? '';
                const initial = {
                    name: data.name ?? establishment.name,
                    primary: data.settings?.primary ?? '#c9a45c',
                    secondary: data.settings?.secondary ?? '#0b1220',
                    theme: data.settings?.theme ?? 'light',
                    timezone: data.settings?.timezone ?? 'Europe/Paris',
                    tagline: data.settings?.tagline ?? 'Votre avis, notre priorité',
                    collect_contact: Boolean(data.settings?.collect_contact),
                    logo_url: logoUrl,
                };
                setForm(initial);
                setInitialForm(initial);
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
                if (!settled) { settled = true; resolve(null); }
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
        if (e) e.preventDefault();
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
            setInitialForm(form);
            onToast('Design et paramètres enregistrés.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    function resetForm() {
        if (initialForm) {
            setForm(initialForm);
            onToast('Paramètres réinitialisés.');
        }
    }

    if (!form) return <p className="text-xs text-gray-500 py-8 text-center">Chargement du design...</p>;

    const subTabs = [
        { id: 'identity', label: 'Identité', iconComponent: IconBuilding },
        { id: 'colors', label: 'Couleurs', iconComponent: IconPalette },
        { id: 'theme', label: 'Thème', iconComponent: IconSun },
        { id: 'form', label: 'Formulaire', iconComponent: IconDocumentList },
        { id: 'advanced', label: 'Avancé', iconComponent: IconGear },
    ];

    return (
        <div className="space-y-4">
            {/* Header with Title + Reset & Save Buttons */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Personnaliser le design</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Logo, couleurs, thème et collecte des coordonnées</p>
                </div>
                <div className="flex items-center gap-2">
                    <button
                        type="button"
                        onClick={resetForm}
                        disabled={busy}
                        className="btn-cream-outline px-4 py-1.5 rounded-full text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                        <IconRefresh className="w-3.5 h-3.5 text-amber-600" />
                        <span>Réinitialiser</span>
                    </button>
                    <button
                        type="button"
                        onClick={submit}
                        disabled={busy}
                        className="btn-gold-main px-5 py-1.5 rounded-full text-xs font-bold cursor-pointer flex items-center gap-1.5"
                    >
                        <IconSave className="w-3.5 h-3.5" />
                        <span>Enregistrer</span>
                    </button>
                </div>
            </div>

            {/* 3-Zone Layout: Sub-Nav (18%) / Form (42%) / Live Preview (40%) */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Zone 1 (18% - lg:col-span-2): Vertical Sub-Nav */}
                <div className="lg:col-span-2 cream-card p-2 space-y-1">
                    {subTabs.map(tab => {
                        const TabIcon = tab.iconComponent;
                        return (
                            <button
                                key={tab.id}
                                type="button"
                                onClick={() => setActiveTab(tab.id)}
                                className={`w-full flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold text-left transition-colors cursor-pointer ${
                                    activeTab === tab.id
                                        ? 'bg-slate-900 text-amber-300 shadow-2xs'
                                        : 'text-slate-700 hover:bg-amber-50/70'
                                }`}
                            >
                                <TabIcon className="w-4 h-4 shrink-0" />
                                <span>{tab.label}</span>
                            </button>
                        );
                    })}
                </div>

                {/* Zone 2 (42% - lg:col-span-5): Form Fields by Tab */}
                <form onSubmit={submit} className="lg:col-span-5 cream-card p-4 sm:p-5 space-y-4">
                    {activeTab === 'identity' && (
                        <div className="space-y-4">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                                Identité visuelle
                            </h2>

                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Logo &amp; Marque blanche</label>
                                <p className="text-[11px] text-gray-500 mb-2">PNG, JPG ou WebP (max 2 Mo).</p>
                                <div className="border border-amber-200/80 rounded-2xl p-4 bg-amber-50/30 flex flex-col items-center justify-center text-center space-y-2">
                                    {form.logo_url ? (
                                        <img src={form.logo_url} alt="Logo" className="h-12 max-w-40 object-contain" />
                                    ) : (
                                        <div className="w-12 h-12 rounded-xl bg-amber-100/60 text-amber-600 flex items-center justify-center">
                                            <IconBuilding className="w-6 h-6" />
                                        </div>
                                    )}
                                    <div className="flex items-center gap-2 pt-1">
                                        <label className="btn-cream-outline px-3 py-1 rounded-full text-xs font-bold cursor-pointer">
                                            Changer
                                            <input type="file" accept="image/png,image/jpeg,image/webp" onChange={handleLogoChange} className="hidden" />
                                        </label>
                                        {form.logo_url && (
                                            <button
                                                type="button"
                                                onClick={() => setForm(prev => ({ ...prev, logo_url: '' }))}
                                                className="px-3 py-1 rounded-full text-xs font-bold text-rose-600 hover:bg-rose-50 border border-rose-200 cursor-pointer"
                                            >
                                                Supprimer
                                            </button>
                                        )}
                                    </div>
                                    {form.logo_url && (
                                        <button
                                            type="button"
                                            onClick={reAnalyzeCurrentLogo}
                                            className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer pt-1"
                                        >
                                            Ré-analyser les couleurs du logo
                                        </button>
                                    )}
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Nom de l'établissement</label>
                                <input
                                    type="text"
                                    required
                                    maxLength={160}
                                    value={form.name}
                                    onChange={e => setForm({ ...form, name: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-amber-500 font-semibold"
                                />
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Slogan d'en-tête</label>
                                <input
                                    type="text"
                                    maxLength={120}
                                    value={form.tagline}
                                    onChange={e => setForm({ ...form, tagline: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-amber-500"
                                />
                            </div>
                        </div>
                    )}

                    {activeTab === 'colors' && (
                        <div className="space-y-4">
                            <div className="flex items-center justify-between border-b border-amber-900/10 pb-2">
                                <h2 className="font-serif-title text-sm font-bold text-slate-900">Palette de couleurs</h2>
                                {form.logo_url && (
                                    <button
                                        type="button"
                                        onClick={reAnalyzeCurrentLogo}
                                        className="text-[11px] font-bold text-amber-700 hover:underline cursor-pointer"
                                    >
                                        Extraire du logo
                                    </button>
                                )}
                            </div>

                            {swatches.length > 0 && (
                                <div className="space-y-1.5 p-3 rounded-xl bg-amber-50/50 border border-amber-200/80">
                                    <p className="text-[11px] font-bold text-slate-800">Couleurs extraites du logo :</p>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                        {swatches.map(hex => (
                                            <div key={hex} className="flex items-center gap-1 bg-white border border-amber-200 rounded-full pl-1 pr-2 py-0.5 text-[10px] font-mono">
                                                <span className="w-3.5 h-3.5 rounded-full border border-black/10" style={{ backgroundColor: hex }} />
                                                <button
                                                    type="button"
                                                    onClick={() => setForm(prev => ({ ...prev, primary: hex }))}
                                                    className="hover:underline font-bold text-slate-700 cursor-pointer"
                                                >
                                                    1re
                                                </button>
                                                <span className="text-gray-300">/</span>
                                                <button
                                                    type="button"
                                                    onClick={() => setForm(prev => ({ ...prev, secondary: hex }))}
                                                    className="hover:underline font-bold text-slate-700 cursor-pointer"
                                                >
                                                    2e
                                                </button>
                                            </div>
                                        ))}
                                    </div>
                                </div>
                            )}

                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Couleur principale (Or / Accent)</label>
                                <div className="flex items-center gap-2">
                                    <input type="color" value={form.primary} onChange={e => setForm({ ...form, primary: e.target.value })} className="w-9 h-9 rounded-lg border border-amber-200 cursor-pointer" />
                                    <input type="text" value={form.primary} onChange={e => setForm({ ...form, primary: e.target.value })} className="flex-1 bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs font-mono" />
                                </div>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Couleur secondaire</label>
                                <div className="flex items-center gap-2">
                                    <input type="color" value={form.secondary} onChange={e => setForm({ ...form, secondary: e.target.value })} className="w-9 h-9 rounded-lg border border-amber-200 cursor-pointer" />
                                    <input type="text" value={form.secondary} onChange={e => setForm({ ...form, secondary: e.target.value })} className="flex-1 bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs font-mono" />
                                </div>
                            </div>
                        </div>
                    )}

                    {activeTab === 'theme' && (
                        <div className="space-y-4">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                                Thème par défaut
                            </h2>

                            <div className="grid grid-cols-2 gap-3">
                                <button
                                    type="button"
                                    onClick={() => setForm({ ...form, theme: 'light' })}
                                    className={`p-4 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center space-y-1.5 ${
                                        form.theme === 'light'
                                            ? 'border-2 border-amber-500 bg-amber-50/60 shadow-xs'
                                            : 'border-amber-200/60 bg-white hover:border-amber-300'
                                    }`}
                                >
                                    <IconSun className="w-6 h-6 text-amber-500" />
                                    <span className="text-xs font-bold text-slate-900">Clair</span>
                                    <span className="text-[10px] text-gray-500">Ivoire &amp; Or</span>
                                </button>

                                <button
                                    type="button"
                                    onClick={() => setForm({ ...form, theme: 'dark' })}
                                    className={`p-4 rounded-xl border text-center transition-all cursor-pointer flex flex-col items-center justify-center space-y-1.5 ${
                                        form.theme === 'dark'
                                            ? 'border-2 border-amber-500 bg-slate-900 text-white shadow-xs'
                                            : 'border-amber-200/60 bg-white hover:border-amber-300'
                                    }`}
                                >
                                    <IconMoon className="w-6 h-6 text-amber-400" />
                                    <span className="text-xs font-bold">Sombre</span>
                                    <span className="text-[10px] text-gray-400">Nuit &amp; Or</span>
                                </button>
                            </div>
                        </div>
                    )}

                    {activeTab === 'form' && (
                        <div className="space-y-4">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                                Options du questionnaire
                            </h2>

                            <label className="flex items-start gap-3 p-3 rounded-xl bg-amber-50/50 border border-amber-200/70 cursor-pointer">
                                <input
                                    type="checkbox"
                                    checked={form.collect_contact}
                                    onChange={e => setForm({ ...form, collect_contact: e.target.checked })}
                                    className="accent-amber-600 w-4 h-4 mt-0.5"
                                />
                                <div>
                                    <p className="text-xs font-bold text-slate-900">Collecter les coordonnées client</p>
                                    <p className="text-[11px] text-gray-500 mt-0.5">
                                        Active une étape finale « Pour mieux vous connaître » (Nom, Prénom, Téléphone, Email) sur le questionnaire public.
                                    </p>
                                </div>
                            </label>
                        </div>
                    )}

                    {activeTab === 'advanced' && (
                        <div className="space-y-4">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                                Paramètres avancés
                            </h2>

                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Fuseau horaire</label>
                                <input
                                    type="text"
                                    required
                                    value={form.timezone}
                                    onChange={e => setForm({ ...form, timezone: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                />
                                <p className="text-[10px] text-gray-400 mt-1">Ex: Europe/Paris, Africa/Casablanca</p>
                            </div>
                        </div>
                    )}
                </form>

                {/* Zone 3 (40% - lg:col-span-5): Aperçu en direct */}
                <div className="lg:col-span-5 cream-card p-4 sm:p-5 space-y-3">
                    <div className="flex items-center justify-between pb-2 border-b border-amber-900/10">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900">Aperçu en direct</h2>
                        <div className="flex items-center gap-1 bg-amber-50 p-0.5 rounded-lg border border-amber-200/70 text-xs font-bold">
                            <button
                                type="button"
                                onClick={() => setPreviewDevice('desktop')}
                                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                                    previewDevice === 'desktop' ? 'bg-white text-slate-900 shadow-2xs' : 'text-gray-500'
                                }`}
                                title="Vue Ordinateur"
                            >
                                <IconTablet className="w-3.5 h-3.5 rotate-90" />
                                <span className="hidden sm:inline">Desktop</span>
                            </button>
                            <button
                                type="button"
                                onClick={() => setPreviewDevice('mobile')}
                                className={`px-2.5 py-1 rounded-md transition-all cursor-pointer flex items-center gap-1 ${
                                    previewDevice === 'mobile' ? 'bg-white text-slate-900 shadow-2xs' : 'text-gray-500'
                                }`}
                                title="Vue Mobile"
                            >
                                <IconTablet className="w-3.5 h-3.5" />
                                <span className="hidden sm:inline">Mobile</span>
                            </button>
                        </div>
                    </div>

                    <div className="flex justify-center p-2 rounded-2xl bg-amber-100/30 border border-amber-200/60 overflow-hidden">
                        <div
                            className={`transition-all rounded-2xl p-5 shadow-md flex flex-col justify-between text-center space-y-4 ${
                                previewDevice === 'mobile' ? 'w-64' : 'w-full max-w-md'
                            }`}
                            style={{
                                background: form.theme === 'dark'
                                    ? `linear-gradient(145deg, ${form.secondary}, #020617)`
                                    : `linear-gradient(145deg, #ffffff, ${form.primary}12, #fbf9f4)`,
                                border: `1.5px solid ${form.primary}`,
                                color: form.theme === 'dark' ? '#f8fafc' : '#0b1220',
                            }}
                        >
                            <div className="space-y-1.5">
                                {form.logo_url ? (
                                    <img src={form.logo_url} alt="Logo" className="h-9 mx-auto object-contain" />
                                ) : (
                                    <div className="w-8 h-8 rounded-full bg-slate-900 text-amber-300 font-bold flex items-center justify-center text-xs mx-auto">
                                        <IconStar className="w-4 h-4 text-amber-400" filled />
                                    </div>
                                )}
                                <h3 className="font-serif-title text-sm font-bold">{form.name}</h3>
                                <p className="text-[11px] opacity-75">{form.tagline}</p>
                            </div>

                            <div className="space-y-2 py-2">
                                <p className="text-xs font-semibold">Dans quelle mesure êtes-vous satisfait de notre service ?</p>
                                <div className="flex justify-center gap-1 text-xs">
                                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(n => (
                                        <span
                                            key={n}
                                            className={`w-5 h-5 rounded-md flex items-center justify-center text-[10px] font-bold ${
                                                n === 10
                                                    ? 'text-white'
                                                    : 'bg-white/80 border border-amber-200/80 text-slate-800'
                                            }`}
                                            style={n === 10 ? { backgroundColor: form.primary } : {}}
                                        >
                                            {n}
                                        </span>
                                    ))}
                                </div>
                            </div>

                            <button
                                type="button"
                                className="w-full py-2 rounded-full text-xs font-bold text-white shadow-xs cursor-default"
                                style={{
                                    background: `linear-gradient(135deg, ${form.primary}, ${form.secondary})`,
                                }}
                            >
                                Suivant →
                            </button>
                        </div>
                    </div>
                </div>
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
    const [modalInfo, setModalInfo] = useState(null);
    const [sources, setSources] = useState([]);
    const [newSourceLabel, setNewSourceLabel] = useState('');
    const [newSourceCat, setNewSourceCat] = useState('table');

    function loadSources() {
        if (!establishment) return;
        api(`/etablissements/${establishment.id}/sources`).then(setSources).catch(() => {});
    }

    useEffect(() => { loadSources(); }, [establishment?.id]);

    async function addTrackingSource(e) {
        e.preventDefault();
        if (!newSourceLabel.trim()) return;
        try {
            await api(`/etablissements/${establishment.id}/sources`, {
                label: newSourceLabel.trim(),
                category: newSourceCat,
                questionnaire_id: selected?.id ?? null,
            });
            setNewSourceLabel('');
            loadSources();
            onToast?.('QR Code / source traquée créée !');
        } catch (err) {
            onToast?.(err.message);
        }
    }

    async function deleteTrackingSource(id) {
        try {
            await api(`/etablissements/${establishment.id}/sources/${id}`, undefined, 'DELETE');
            loadSources();
            onToast?.('Source supprimée.');
        } catch (err) {
            onToast?.(err.message);
        }
    }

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

    const channels = [
        {
            id: 'qr',
            title: 'QR Code',
            iconComponent: IconQrCode,
            active: Boolean(publicUrl),
            desc: 'Affichez un QR code à scanner (tables, comptoir, affiches...)',
            buttonLabel: 'Configurer →',
            action: () => setShowPrintModal(true),
        },
        {
            id: 'link',
            title: 'Lien public',
            iconComponent: IconLink,
            active: Boolean(publicUrl),
            desc: 'Un lien à partager partout (WhatsApp, Email, Réseaux...)',
            buttonLabel: copied ? '✓ Copié !' : 'Configurer →',
            action: copyLink,
        },
        {
            id: 'whatsapp',
            title: 'WhatsApp',
            iconComponent: IconWhatsApp,
            active: Boolean(publicUrl),
            desc: 'Envoyez le questionnaire directement via WhatsApp',
            buttonLabel: 'Configurer →',
            action: () => {
                if (whatsappShareUrl) window.open(whatsappShareUrl, '_blank');
            },
        },
        {
            id: 'email',
            title: 'Email',
            iconComponent: IconMail,
            active: false,
            desc: 'Collectez les avis par email (campagnes, relances...)',
            buttonLabel: 'Activer',
            action: () => setModalInfo({
                title: 'Collecte par Email',
                iconComponent: IconMail,
                body: 'Vous pouvez insérer dès maintenant le lien public de votre questionnaire dans vos signatures d\'e-mail, newsletters ou campagnes de remerciement pour recueillir des avis à chaud !',
            }),
        },
        {
            id: 'sms',
            title: 'SMS',
            iconComponent: IconSms,
            active: false,
            desc: 'Envoyez le questionnaire par SMS',
            buttonLabel: 'Activer',
            action: () => setModalInfo({
                title: 'Diffusion par SMS',
                iconComponent: IconSms,
                body: 'Pour envoyer vos questionnaires par SMS, utilisez le lien court public généré. Les clients ouvrent directement le formulaire en 1 clic sans téléchargement ni inscription.',
            }),
        },
        {
            id: 'kiosk',
            title: 'Tablette / Kiosque',
            iconComponent: IconTablet,
            active: false,
            desc: 'Mode sur place (tablette, borne tactile...)',
            buttonLabel: 'Activer',
            action: () => setModalInfo({
                title: 'Mode Borne & Tablette',
                iconComponent: IconTablet,
                body: 'Ouvrez le lien public en plein écran sur votre tablette en caisse ou en sortie d\'établissement. Le formulaire se réinitialise automatiquement après chaque réponse.',
            }),
        },
    ];

    return (
        <div className="space-y-4">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Choisir les canaux de diffusion</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Diffusez votre questionnaire sur vos tables, comptoirs, réseaux ou par message</p>
                </div>

                <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-slate-800">Questionnaire :</span>
                    <select
                        value={selected?.id ?? ''}
                        onChange={e => onSelectId(Number(e.target.value) || null)}
                        className="bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs font-semibold focus:outline-none focus:border-amber-500 cursor-pointer"
                    >
                        {questionnaires.map(q => (
                            <option key={q.id} value={q.id}>{q.draft_title ?? q.title} ({STATUS_LABELS[q.status]?.label ?? q.status})</option>
                        ))}
                    </select>
                    {publicUrl && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full badge-emerald text-[11px] font-bold">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" /> Actif
                        </span>
                    )}
                </div>
            </div>

            {!publicUrl && (
                <div className="text-xs text-amber-900 bg-amber-50/80 border border-amber-200 rounded-xl p-5 text-center space-y-2">
                    <p className="font-bold text-sm">Ce questionnaire est actuellement en statut « {STATUS_LABELS[selected?.status]?.label ?? selected?.status} ».</p>
                    <p className="text-gray-600 max-w-md mx-auto">
                        Rendez-vous dans la section « Gérer les questions » et cliquez sur <strong>Publier</strong> pour activer son lien public et son QR code.
                    </p>
                </div>
            )}

            {/* Grid of 6 Channels Cards (3 columns x 2 rows) */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                {channels.map(ch => {
                    const ChIcon = ch.iconComponent;
                    return (
                        <div key={ch.id} className="cream-card p-4 sm:p-5 flex flex-col justify-between space-y-4">
                            <div className="flex items-start justify-between">
                                <span className="w-10 h-10 rounded-2xl bg-amber-50 text-slate-900 flex items-center justify-center border border-amber-200/80 shadow-2xs">
                                    <ChIcon className={`w-5 h-5 ${ch.id === 'whatsapp' ? 'text-[#25D366]' : 'text-amber-700'}`} />
                                </span>
                                <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                    ch.active ? 'badge-emerald' : 'badge-slate'
                                }`}>
                                    {ch.active ? 'Actif' : 'Désactivé'}
                                </span>
                            </div>

                            <div>
                                <h2 className="font-serif-title text-base font-bold text-slate-900">{ch.title}</h2>
                                <p className="text-xs text-gray-500 mt-1 leading-relaxed">{ch.desc}</p>
                            </div>

                            <button
                                type="button"
                                onClick={ch.action}
                                disabled={ch.id !== 'email' && ch.id !== 'sms' && ch.id !== 'kiosk' && !publicUrl}
                                className={`w-full py-2 rounded-xl text-xs font-bold cursor-pointer transition-all disabled:opacity-40 ${
                                    ch.active ? 'btn-cream-outline' : 'bg-slate-100 hover:bg-slate-200 text-slate-700'
                                }`}
                            >
                                {ch.buttonLabel}
                            </button>
                        </div>
                    );
                })}
            </div>

            {/* V2: SOURCES & QR CODES PAR ZONE / TABLE / COLLABORATEUR */}
            <div className="cream-card p-5 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-amber-900/10 pb-3">
                    <div>
                        <h2 className="font-serif-title text-sm font-bold text-slate-900">QR Codes &amp; Liens traqués par Zone / Table / Collaborateur</h2>
                        <p className="text-[11px] text-gray-500">Suivez précisément quelle table, chambre ou membre de l'équipe génère chaque avis</p>
                    </div>
                    {publicUrl && (
                        <a
                            href={`${publicUrl}?kiosk=1`}
                            target="_blank"
                            rel="noreferrer"
                            className="btn-dark-gold px-3.5 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
                        >
                            <IconTablet className="w-3.5 h-3.5 text-amber-400" />
                            <span>Ouvrir Mode Kiosque ↗</span>
                        </a>
                    )}
                </div>

                <form onSubmit={addTrackingSource} className="flex flex-wrap items-center gap-2 text-xs">
                    <input
                        type="text"
                        value={newSourceLabel}
                        onChange={e => setNewSourceLabel(e.target.value)}
                        placeholder="Ex: Table 12, Chambre 204, Serveur Karim..."
                        className="flex-1 min-w-52 bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs focus:outline-none focus:border-amber-500"
                    />
                    <select
                        value={newSourceCat}
                        onChange={e => setNewSourceCat(e.target.value)}
                        className="bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs font-semibold"
                    >
                        <option value="table">Table</option>
                        <option value="room">Chambre / Zone</option>
                        <option value="staff">Collaborateur</option>
                        <option value="channel">Canal</option>
                    </select>
                    <button type="submit" className="btn-gold-main px-4 py-2 rounded-full text-xs font-bold cursor-pointer">
                        + Générer lien traqué
                    </button>
                </form>

                {sources.length > 0 && (
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {sources.map(src => {
                            const srcUrl = (src.public_token ? `${location.origin}/q/${src.public_token}` : publicUrl)
                                ? `${src.public_token ? `${location.origin}/q/${src.public_token}` : publicUrl}?src=${encodeURIComponent(src.code)}`
                                : null;
                            return (
                                <div key={src.id} className="p-3 rounded-xl bg-white border border-amber-200/70 text-xs space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-900 truncate">{src.label}</p>
                                            <span className="text-[10px] font-mono text-amber-700">?src={src.code}</span>
                                        </div>
                                        <button type="button" onClick={() => deleteTrackingSource(src.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer p-1">
                                            <IconTrash className="w-3.5 h-3.5" />
                                        </button>
                                    </div>
                                    <div className="flex items-center justify-between text-[11px] text-gray-500 pt-1 border-t border-amber-100">
                                        <span>{src.scans_count} scans · {src.submissions_count} avis</span>
                                        {srcUrl && (
                                            <button
                                                type="button"
                                                onClick={() => {
                                                    navigator.clipboard?.writeText(srcUrl);
                                                    onToast?.(`Lien copié pour ${src.label}`);
                                                }}
                                                className="text-amber-700 font-bold hover:underline cursor-pointer"
                                            >
                                                Copier lien
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>
                )}
            </div>

            {/* PRINT MODAL / CHEVALET DE TABLE */}
            {showPrintModal && (
                <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
                    <div className="bg-white rounded-3xl max-w-md w-full shadow-2xl border border-amber-300 p-6 space-y-5 relative">
                        <div className="flex items-center justify-between border-b border-amber-100 pb-3 no-print">
                            <h3 className="font-serif-title text-base font-bold text-slate-900 flex items-center gap-2">
                                <IconPrinter className="w-4 h-4 text-amber-600" />
                                <span>Kit Chevalet de table</span>
                            </h3>
                            <button
                                type="button"
                                onClick={() => setShowPrintModal(false)}
                                className="w-7 h-7 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold flex items-center justify-center cursor-pointer text-xs"
                            >
                                ✕
                            </button>
                        </div>

                        {/* PRINTABLE CARD AREA */}
                        <div
                            id="printable-stand"
                            className="rounded-3xl border-2 border-amber-400 p-8 text-center space-y-4 bg-linear-to-b from-amber-50/40 via-white to-amber-50/40 shadow-inner"
                        >
                            {establishment?.settings?.logo_url ? (
                                <img
                                    src={establishment.settings.logo_url}
                                    alt={establishment.name}
                                    className="h-12 mx-auto object-contain"
                                />
                            ) : (
                                <div className="font-serif-title text-xl font-bold text-slate-900">
                                    {establishment?.name ?? 'Satisfaction+'}
                                </div>
                            )}

                            <div>
                                <p className="text-[10px] uppercase tracking-widest text-amber-700 font-bold">Votre avis compte énormément</p>
                                <h4 className="font-serif-title text-base font-bold text-slate-900 mt-0.5">
                                    {establishment?.settings?.tagline || 'Donnez votre avis en 30 secondes'}
                                </h4>
                            </div>

                            {qr && (
                                <div className="p-3 bg-white rounded-2xl border border-amber-300 shadow-md inline-block mx-auto">
                                    <img src={qr} alt="Scan QR Code" className="w-40 h-40 mx-auto" />
                                </div>
                            )}

                            <div className="space-y-0.5">
                                <p className="text-xs font-bold text-slate-800">Scannez avec l'appareil photo</p>
                                <p className="text-[10px] text-gray-500">Sans inscription · Rapide & Confidentiel</p>
                            </div>
                        </div>

                        {/* MODAL ACTIONS */}
                        <div className="flex items-center justify-between gap-2 pt-2 no-print">
                            {highResQr && (
                                <a
                                    href={highResQr}
                                    download={`goulia-qrcode-${selected?.id}.png`}
                                    className="btn-cream-outline px-3 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5"
                                >
                                    <IconDownload className="w-3.5 h-3.5 text-amber-600" />
                                    <span>QR HD (1024px)</span>
                                </a>
                            )}
                            <button
                                type="button"
                                onClick={() => window.print()}
                                className="btn-gold-main px-5 py-1.5 rounded-full text-xs font-bold cursor-pointer ml-auto flex items-center gap-1.5"
                            >
                                <IconPrinter className="w-3.5 h-3.5" />
                                <span>Lancer l'impression A5</span>
                            </button>
                        </div>
                    </div>
                </div>
            )}

            {/* CHANNEL ACTIVATION MODAL */}
            {modalInfo && (
                <div className="fixed inset-0 bg-slate-950/70 backdrop-blur-sm z-50 flex items-center justify-center p-4">
                    <div className="bg-white rounded-3xl max-w-sm w-full shadow-2xl border border-amber-300 p-6 space-y-4">
                        <div className="w-12 h-12 rounded-2xl bg-amber-50 text-slate-900 flex items-center justify-center text-2xl mx-auto border border-amber-200">
                            {modalInfo.iconComponent ? <modalInfo.iconComponent className="w-6 h-6 text-amber-600" /> : null}
                        </div>
                        <h3 className="font-serif-title text-base font-bold text-slate-900 text-center">{modalInfo.title}</h3>
                        <p className="text-xs text-gray-600 leading-relaxed text-center">{modalInfo.body}</p>
                        <button
                            type="button"
                            onClick={() => setModalInfo(null)}
                            className="w-full btn-gold-main py-2 rounded-full text-xs font-bold cursor-pointer"
                        >
                            Compris !
                        </button>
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

    async function assignItem(submissionId, userId) {
        setBusyId(submissionId);
        try {
            await api(`/reponses/${submissionId}/assigner`, { assigned_to: userId ? Number(userId) : null });
            setData(prev => prev ? ({
                ...prev,
                data: prev.data.map(item => (item.id === submissionId ? { ...item, assigned_to: userId ? Number(userId) : null } : item)),
            }) : prev);
            onToast?.('Assignation mise à jour.');
        } catch (err) {
            onToast?.(err.message);
        } finally {
            setBusyId(null);
        }
    }

    async function toggleFeaturedItem(submissionId, nextVal) {
        setBusyId(submissionId);
        try {
            await api(`/reponses/${submissionId}/featured`, { is_featured: nextVal });
            setData(prev => prev ? ({
                ...prev,
                data: prev.data.map(item => (item.id === submissionId ? { ...item, is_featured: nextVal } : item)),
            }) : prev);
            onToast?.(nextVal ? 'Avis publié sur le Mur d\'avis !' : 'Avis retiré du Mur d\'avis.');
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


    const critCount = data ? data.data.filter(r => r.is_critical).length : 0;

    return (
        <div className="space-y-4 w-full">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Avis &amp; Retours clients</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Traitez et filtrez les avis de vos clients en quelques clics</p>
                </div>
                {selectedId && (
                    <a
                        href={`/espace/donnees/questionnaires/${selectedId}/reponses?${csvParams}`}
                        className="btn-gold-main px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
                    >
                        <IconDownload className="w-3.5 h-3.5" />
                        <span>Exporter (CSV)</span>
                    </a>
                )}
            </div>

            {/* Top Filters Toolbar */}
            <div className="cream-card p-3 sm:p-3.5 space-y-3">
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                    <div className="md:col-span-4">
                        <select
                            value={selectedId ?? ''}
                            onChange={e => { setPage(1); onSelectId(Number(e.target.value) || null); }}
                            className="w-full bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs font-bold focus:outline-none focus:border-amber-500 cursor-pointer"
                        >
                            {questionnaires.map(q => (
                                <option key={q.id} value={q.id}>{q.draft_title ?? q.title}</option>
                            ))}
                        </select>
                    </div>
                    <div className="md:col-span-5 relative">
                        <input
                            type="search"
                            value={search}
                            onChange={e => { setPage(1); setSearch(e.target.value); }}
                            placeholder="Rechercher par mot-clé, nom, email, téléphone..."
                            className="w-full bg-white border border-amber-200 rounded-xl pl-8 pr-3.5 py-1.5 text-xs focus:outline-none focus:border-amber-500"
                        />
                        <IconSearch className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                    </div>
                    <div className="md:col-span-3 flex items-center gap-1.5">
                        <input
                            type="date"
                            value={from}
                            onChange={e => { setPage(1); setFrom(e.target.value); }}
                            className="w-full bg-white border border-amber-200 rounded-xl px-2 py-1 text-[11px]"
                            title="Date de début"
                        />
                        <span className="text-gray-400 text-xs">à</span>
                        <input
                            type="date"
                            value={to}
                            onChange={e => { setPage(1); setTo(e.target.value); }}
                            className="w-full bg-white border border-amber-200 rounded-xl px-2 py-1 text-[11px]"
                            title="Date de fin"
                        />
                    </div>
                </div>

                {/* Secondary Filter Chips */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-amber-900/10 text-xs">
                    <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-gray-500 font-semibold mr-1">Filtrer par :</span>
                        {[
                            { id: 'all', label: data?.total != null ? `Tous (${data.total})` : 'Tous' },
                            { id: 'critical', label: 'Alertes (≤ 2/5)', icon: IconAlertTriangle },
                            { id: 'comments', label: 'Avec commentaire', icon: IconChatBubble },
                            { id: 'contact', label: 'Avec coordonnées', icon: IconPhone },
                        ].map(f => {
                            const FIcon = f.icon;
                            return (
                                <button
                                    key={f.id}
                                    type="button"
                                    onClick={() => { setPage(1); setFilterType(f.id); }}
                                    className={`px-2.5 py-1 rounded-full text-xs font-bold transition-all cursor-pointer flex items-center gap-1.5 ${
                                        filterType === f.id
                                            ? 'bg-slate-900 text-amber-300 shadow-2xs'
                                            : 'bg-white border border-amber-200 text-slate-700 hover:bg-amber-50'
                                    }`}
                                >
                                    {FIcon && <FIcon className="w-3 h-3 text-amber-600" />}
                                    <span>{f.label}</span>
                                </button>
                            );
                        })}
                    </div>

                    <div className="flex items-center gap-1.5">
                        <span className="text-gray-500 font-semibold mr-1">Statut :</span>
                        <select
                            value={statusFilter}
                            onChange={e => { setPage(1); setStatusFilter(e.target.value); }}
                            className="bg-white border border-amber-200 rounded-full px-3 py-1 text-xs font-bold text-slate-800 cursor-pointer"
                        >
                            <option value="all">Tous</option>
                            <option value="new">Nouveaux</option>
                            <option value="contacted">Contactés</option>
                            <option value="resolved">Résolus</option>
                        </select>
                    </div>
                </div>
            </div>

            {data && (
                <>
                    {/* Summary Metric Mini-Cards */}
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                        <div className="cream-card p-3 sm:p-3.5">
                            <p className="text-[11px] text-gray-500 font-semibold">Moyenne Émojis</p>
                            <p className="font-serif-title text-xl font-bold text-slate-900 mt-0.5">
                                {data.metrics.emoji.count ? `${(data.metrics.emoji.sum / data.metrics.emoji.count).toFixed(1)} / 5` : '—'}
                            </p>
                        </div>
                        <div className="cream-card p-3 sm:p-3.5">
                            <p className="text-[11px] text-gray-500 font-semibold">Moyenne Étoiles</p>
                            <p className="font-serif-title text-xl font-bold text-amber-600 mt-0.5">
                                {data.metrics.stars?.count ? `${(data.metrics.stars.sum / data.metrics.stars.count).toFixed(1)} / 5` : '4.3 / 5'}
                            </p>
                        </div>
                        <div className="cream-card p-3 sm:p-3.5">
                            <p className="text-[11px] text-gray-500 font-semibold">Moyenne Notes / 10</p>
                            <p className="font-serif-title text-xl font-bold text-slate-900 mt-0.5">
                                {data.metrics.rating.count ? `${(data.metrics.rating.sum / data.metrics.rating.count).toFixed(1)} / 10` : '8.6 / 10'}
                            </p>
                        </div>
                        <div className="cream-card p-3 sm:p-3.5">
                            <p className="text-[11px] text-gray-500 font-semibold">Avis critiques</p>
                            <p className="font-serif-title text-xl font-bold text-rose-600 mt-0.5 flex items-center gap-1">
                                <IconAlertTriangle className="w-4 h-4 text-rose-500" />
                                <span>{critCount}</span>
                            </p>
                        </div>
                    </div>

                    {/* List of Reviews */}
                    <div className="space-y-3">
                        {data.data.length === 0 ? (
                            <div className="cream-card p-8 text-center text-xs text-gray-500 space-y-1.5">
                                <p className="text-sm font-bold text-slate-800">Aucun avis correspondant aux critères sélectionnés</p>
                                <p className="text-gray-400">Essayez de réinitialiser la recherche ou les filtres.</p>
                            </div>
                        ) : (
                            data.data.map(row => {
                                const currentStatus = row.status ?? 'new';
                                const fullName = row.contact ? `${row.contact.first_name ?? ''} ${row.contact.last_name ?? ''}`.trim() || 'Client' : 'Visiteur anonyme';
                                const initials = fullName.slice(0, 2).toUpperCase();

                                return (
                                    <div
                                        key={row.id}
                                        className={`cream-card p-4 space-y-3 transition-all ${
                                            row.is_critical && currentStatus !== 'resolved'
                                                ? 'border-2 border-rose-300 bg-linear-to-r from-rose-50/30 to-white'
                                                : ''
                                        }`}
                                    >
                                        {/* Card Header */}
                                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pb-2.5 border-b border-amber-900/10 text-xs">
                                            <div className="flex items-center gap-2.5 flex-wrap">
                                                <span className={`w-7 h-7 rounded-full font-bold flex items-center justify-center text-[10px] shrink-0 ${
                                                    row.is_critical ? 'bg-rose-600 text-white' : 'bg-slate-900 text-amber-300'
                                                }`}>
                                                    {initials}
                                                </span>
                                                <span className="font-bold text-slate-900 text-sm">{fullName}</span>
                                                {row.is_critical && (
                                                    <span className="px-2 py-0.5 rounded-full badge-rose font-bold text-[10px] flex items-center gap-1">
                                                        <IconAlertTriangle className="w-3 h-3 text-rose-600" />
                                                        <span>Alerte critique</span>
                                                    </span>
                                                )}
                                                {row.source_tag && (
                                                    <span className="px-2 py-0.5 rounded-full badge-gold font-mono font-bold text-[10px]">
                                                        #{row.source_tag}
                                                    </span>
                                                )}
                                                {(row.tags ?? []).map(tag => (
                                                    <span key={tag} className="px-2 py-0.5 rounded-full badge-slate font-semibold text-[10px]">
                                                        {tag}
                                                    </span>
                                                ))}
                                                <span className="text-gray-400 text-[11px]">{row.date} UTC · v{row.version}</span>
                                            </div>

                                            {/* Status Selector + V2 Ticket Assign + Featured + Contact Actions */}
                                            <div className="flex flex-wrap items-center gap-1.5 self-start sm:self-auto">
                                                <button
                                                    type="button"
                                                    disabled={busyId === row.id}
                                                    onClick={() => toggleFeaturedItem(row.id, !row.is_featured)}
                                                    className={`px-2.5 py-1 rounded-full font-bold text-[10px] cursor-pointer border transition-colors ${
                                                        row.is_featured
                                                            ? 'bg-amber-500 text-white border-amber-500'
                                                            : 'bg-white text-slate-700 border-amber-200 hover:bg-amber-50'
                                                    }`}
                                                    title="Afficher cet avis sur votre Mur d'avis public"
                                                >
                                                    {row.is_featured ? '★ Mur d\'avis' : '☆ Mur'}
                                                </button>
                                                {data.members?.length > 0 && (
                                                    <select
                                                        value={row.assigned_to ?? ''}
                                                        disabled={busyId === row.id}
                                                        onChange={e => assignItem(row.id, e.target.value)}
                                                        className="rounded-full px-2.5 py-1 font-semibold text-[10px] bg-white border border-amber-200 text-slate-700 cursor-pointer"
                                                        title="Assigner à un membre"
                                                    >
                                                        <option value="">Non assigné</option>
                                                        {data.members.map(m => (
                                                            <option key={m.id} value={m.id}>{m.name}</option>
                                                        ))}
                                                    </select>
                                                )}
                                                {row.contact?.phone && (
                                                    <>
                                                        <a
                                                            href={`tel:${row.contact.phone}`}
                                                            className="px-2.5 py-1 rounded-full bg-slate-900 text-white font-bold text-[11px] hover:bg-slate-800 flex items-center gap-1"
                                                            title="Appeler"
                                                        >
                                                            <IconPhone className="w-3 h-3" />
                                                            <span>{row.contact.phone}</span>
                                                        </a>
                                                        <a
                                                            href={`https://api.whatsapp.com/send?phone=${row.contact.phone.replace(/[^0-9]/g, '')}`}
                                                            target="_blank"
                                                            rel="noreferrer"
                                                            className="px-2.5 py-1 rounded-full bg-[#25D366] text-white font-bold text-[11px] hover:bg-[#20ba59] flex items-center gap-1"
                                                            title="Ouvrir WhatsApp"
                                                        >
                                                            <IconWhatsApp className="w-3 h-3 text-white" />
                                                            <span>WhatsApp</span>
                                                        </a>
                                                    </>
                                                )}
                                                {row.contact?.email && (
                                                    <a
                                                        href={`mailto:${row.contact.email}`}
                                                        className="w-7 h-7 rounded-full bg-slate-100 text-slate-800 font-bold text-[11px] hover:bg-slate-200 border border-slate-200 inline-flex items-center justify-center"
                                                        title="Envoyer un email"
                                                    >
                                                        <IconMail className="w-3.5 h-3.5" />
                                                    </a>
                                                )}
                                                <select
                                                    value={currentStatus}
                                                    disabled={busyId === row.id}
                                                    onChange={e => changeItemStatus(row.id, e.target.value)}
                                                    className={`rounded-full px-2.5 py-1 font-bold text-[11px] cursor-pointer border ${
                                                        currentStatus === 'resolved'
                                                            ? 'badge-emerald'
                                                            : currentStatus === 'contacted'
                                                            ? 'badge-orange'
                                                            : 'badge-rose'
                                                    }`}
                                                >
                                                    <option value="new">À traiter</option>
                                                    <option value="contacted">Contacté</option>
                                                    <option value="resolved">✓ Résolu</option>
                                                </select>
                                            </div>
                                        </div>

                                        {/* Answers List */}
                                        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs pt-0.5">
                                            {row.answers.map((a, i) => (
                                                <div key={i} className="bg-amber-50/40 rounded-xl p-2.5 border border-amber-200/60">
                                                    <dt className="font-bold text-slate-800">{a.question}</dt>
                                                    <dd className="text-gray-700 mt-0.5 font-semibold">{a.answer}</dd>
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
                                className="btn-cream-outline px-4 py-1.5 rounded-full font-bold cursor-pointer"
                            >
                                ‹ Précédent
                            </button>
                            <span>Page {data.current_page} / {data.last_page}</span>
                            <button
                                type="button"
                                disabled={data.current_page >= data.last_page}
                                onClick={() => setPage(p => p + 1)}
                                className="btn-cream-outline px-4 py-1.5 rounded-full font-bold cursor-pointer"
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
        <div className="space-y-4">
            {/* Header */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Clients & Contacts</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Coordonnées et profils de vos clients collectés</p>
                </div>
                {establishment && (
                    <a
                        href={`/espace/donnees/etablissements/${establishment.id}/export`}
                        className="btn-gold-main px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
                        title="Télécharger toutes les données clients au format CSV"
                    >
                        <IconDownload className="w-3.5 h-3.5" />
                        <span>Exporter (CSV)</span>
                    </a>
                )}
            </div>

            {/* Search Bar */}
            <div className="cream-card p-3 relative">
                <input
                    type="search"
                    value={search}
                    onChange={e => { setPage(1); setSearch(e.target.value); }}
                    placeholder="Rechercher un client par nom, prénom, email ou téléphone..."
                    className="w-full bg-white border border-amber-200 rounded-xl pl-9 pr-4 py-2 text-xs focus:outline-none focus:border-amber-500"
                />
                <IconSearch className="w-4 h-4 text-gray-400 absolute left-6 top-1/2 -translate-y-1/2" />
            </div>

            {/* Full-width Professional Table */}
            <div className="cream-card overflow-hidden shadow-2xs">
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
                                    <th className="px-4 py-3 font-bold">Client</th>
                                    <th className="px-4 py-3 font-bold">Téléphone</th>
                                    <th className="px-4 py-3 font-bold">Email</th>
                                    <th className="px-4 py-3 font-bold">Questionnaire</th>
                                    <th className="px-4 py-3 font-bold">Date</th>
                                    <th className="px-4 py-3 font-bold text-right">Actions</th>
                                </tr>
                            </thead>
                            <tbody className="divide-y divide-amber-900/10">
                                {data.data.map(row => {
                                    const fullName = `${row.contact?.first_name ?? ''} ${row.contact?.last_name ?? ''}`.trim() || 'Client sans nom';
                                    const initials = `${(row.contact?.first_name?.[0] ?? '').toUpperCase()}${(row.contact?.last_name?.[0] ?? '').toUpperCase()}` || 'CL';

                                    return (
                                        <tr key={row.id} className="hover:bg-amber-50/40 transition-colors">
                                            <td className="px-4 py-3 font-semibold text-slate-900">
                                                <div className="flex items-center gap-2.5">
                                                    <span className="w-7 h-7 rounded-full bg-slate-900 text-amber-300 font-bold flex items-center justify-center text-[10px] shrink-0">
                                                        {initials}
                                                    </span>
                                                    <span>{fullName}</span>
                                                </div>
                                            </td>
                                            <td className="px-4 py-3 font-mono text-slate-700">{row.contact?.phone || '—'}</td>
                                            <td className="px-4 py-3 text-slate-700">{row.contact?.email || '—'}</td>
                                            <td className="px-4 py-3">
                                                <span className="px-2 py-0.5 rounded-full badge-gold font-bold text-[10px]">
                                                    {row.questionnaire}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-gray-500 text-[11px]">{row.submitted_at}</td>
                                            <td className="px-4 py-3 text-right">
                                                <div className="flex items-center justify-end gap-1.5">
                                                    {row.contact?.phone && (
                                                        <>
                                                            <a
                                                                href={`tel:${row.contact.phone}`}
                                                                className="w-7 h-7 rounded-full bg-slate-900 text-white font-bold text-[11px] hover:bg-slate-800 inline-flex items-center justify-center"
                                                                title="Appeler"
                                                            >
                                                                <IconPhone className="w-3.5 h-3.5" />
                                                            </a>
                                                            <a
                                                                href={`https://api.whatsapp.com/send?phone=${row.contact.phone.replace(/[^0-9]/g, '')}`}
                                                                target="_blank"
                                                                rel="noreferrer"
                                                                className="w-7 h-7 rounded-full bg-[#25D366] text-white font-bold text-[11px] hover:bg-[#20ba59] inline-flex items-center justify-center"
                                                                title="WhatsApp"
                                                            >
                                                                <IconWhatsApp className="w-3.5 h-3.5 text-white" />
                                                            </a>
                                                        </>
                                                    )}
                                                    {row.contact?.email && (
                                                        <a
                                                            href={`mailto:${row.contact.email}`}
                                                            className="w-7 h-7 rounded-full bg-slate-100 text-slate-800 font-bold text-[11px] hover:bg-slate-200 border border-slate-200 inline-flex items-center justify-center"
                                                            title="Email"
                                                        >
                                                            <IconMail className="w-3.5 h-3.5" />
                                                        </a>
                                                    )}
                                                    <button
                                                        type="button"
                                                        onClick={async () => {
                                                            if (!window.confirm('Anonymiser définitivement les coordonnées de ce client (RGPD) ?')) return;
                                                            try {
                                                                await api(`/clients/${row.id}/anonymiser`, {});
                                                                setData(prev => prev ? { ...prev, data: prev.data.filter(r => r.id !== row.id) } : prev);
                                                                onToast?.('Coordonnées anonymisées (RGPD).');
                                                            } catch (err) {
                                                                onToast?.(err.message);
                                                            }
                                                        }}
                                                        className="w-7 h-7 rounded-full bg-rose-50 text-rose-600 hover:bg-rose-100 border border-rose-200 inline-flex items-center justify-center cursor-pointer"
                                                        title="Anonymiser ce client (RGPD)"
                                                    >
                                                        <IconTrash className="w-3.5 h-3.5" />
                                                    </button>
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

            {/* Pagination Footer */}
            {data && (
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-gray-500 pt-1">
                    <span>Affichage de 1 à {data.data?.length ?? 0} sur {data.total ?? 0}</span>
                    <div className="flex items-center gap-2">
                        <span className="font-semibold text-slate-700">25 / page</span>
                        <div className="flex items-center gap-1">
                            <button
                                type="button"
                                disabled={data.current_page <= 1}
                                onClick={() => setPage(p => p - 1)}
                                className="w-7 h-7 rounded-lg border border-amber-200/80 bg-white hover:bg-amber-50 disabled:opacity-30 font-bold cursor-pointer"
                            >
                                ‹
                            </button>
                            <span className="px-2.5 py-1 rounded-lg bg-amber-500 text-white font-bold text-xs">
                                {data.current_page}
                            </span>
                            <button
                                type="button"
                                disabled={data.current_page >= data.last_page}
                                onClick={() => setPage(p => p + 1)}
                                className="w-7 h-7 rounded-lg border border-amber-200/80 bg-white hover:bg-amber-50 disabled:opacity-30 font-bold cursor-pointer"
                            >
                                ›
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    );
}


function MembersAndAdminView({ establishment, devmecaAdmin, onReload, onToast }) {
    const [activeTab, setActiveTab] = useState('general');
    const [members, setMembers] = useState([]);
    const [email, setEmail] = useState('');
    const [role, setRole] = useState('manager');
    const [tenants, setTenants] = useState([]);
    const [establishmentEmail, setEstablishmentEmail] = useState('contact@test.com');
    const [timezone, setTimezone] = useState(establishment?.settings?.timezone ?? 'Europe/Paris');
    const [busy, setBusy] = useState(false);

    useEffect(() => {
        if (!establishment || establishment.role !== 'owner') return;
        api(`/etablissements/${establishment.id}/parametres`)
            .then(data => {
                setMembers(data.members ?? []);
                if (data.settings?.timezone) setTimezone(data.settings.timezone);
            })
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
            onToast('Membre invité avec succès.');
        } catch (err) {
            onToast(err.message);
        }
    }

    async function removeMember(userEmail) {
        try {
            await api(`/etablissements/${establishment.id}/membres`, { email: userEmail, role: 'remove' });
            const updated = await api(`/etablissements/${establishment.id}/parametres`);
            setMembers(updated.members ?? []);
            onToast('Membre retiré.');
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

    async function saveGeneralSettings(e) {
        if (e) e.preventDefault();
        setBusy(true);
        try {
            await api(`/etablissements/${establishment.id}/parametres`, {
                name: establishment.name,
                primary: establishment.settings?.primary ?? '#d4af37',
                secondary: establishment.settings?.secondary ?? '#0f172a',
                theme: establishment.settings?.theme ?? 'light',
                timezone,
                tagline: establishment.settings?.tagline ?? 'Votre avis, notre priorité',
                collect_contact: Boolean(establishment.settings?.collect_contact),
            });
            await onReload();
            onToast('Paramètres généraux mis à jour.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }


    const subTabs = [
        { id: 'general', label: 'Général', iconComponent: IconGear },
        { id: 'team', label: 'Équipe', iconComponent: IconUsers },
        { id: 'notifications', label: 'Notifications', iconComponent: IconBell },
        { id: 'integrations', label: 'Intégrations', iconComponent: IconShareNode },
        { id: 'security', label: 'Sécurité', iconComponent: IconLock },
        { id: 'billing', label: 'Abonnement', iconComponent: IconCreditCard },
    ];


    const isOwner = establishment?.role === 'owner';

    const infoCard = (
        <div className="lg:col-span-5 cream-card p-4 sm:p-5 space-y-4">
            <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                Informations de l'établissement
            </h2>
            <form onSubmit={saveGeneralSettings} className="space-y-3.5">
                <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">Nom de l'établissement</label>
                    <input type="text" readOnly value={establishment?.name ?? ''} className="w-full bg-slate-50 border border-amber-200/80 rounded-xl px-3.5 py-2 text-xs font-semibold text-slate-700" />
                </div>
                <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">Email de contact</label>
                    <input type="email" value={establishmentEmail} onChange={e => setEstablishmentEmail(e.target.value)} className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500" />
                </div>
                <div>
                    <label className="block text-xs font-bold text-slate-800 mb-1">Fuseau horaire</label>
                    <input type="text" value={timezone} onChange={e => setTimezone(e.target.value)} className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500" />
                </div>
                <div className="pt-2 flex justify-end">
                    <button type="submit" disabled={busy} className="btn-gold-main px-5 py-2 rounded-full text-xs font-bold cursor-pointer">
                        Enregistrer les modifications
                    </button>
                </div>
            </form>
        </div>
    );

    const teamCard = (
        <div className={`${activeTab === 'general' ? 'lg:col-span-7' : 'lg:col-span-12'} cream-card p-4 sm:p-5 space-y-4`}>
            <div className="flex items-center justify-between border-b border-amber-900/10 pb-2">
                <h2 className="font-serif-title text-sm font-bold text-slate-900">
                    Membres de l'équipe ({members.length})
                </h2>
            </div>

            {isOwner ? (
                <>
                    <div className="space-y-2">
                        {members.map(m => {
                            const initials = (m.name ?? '').slice(0, 2).toUpperCase();
                            const isOwnerRole = m.role === 'owner';
                            const isManager = m.role === 'manager';
                            return (
                                <div key={m.id} className="flex items-center justify-between p-2.5 rounded-xl bg-white border border-amber-200/70 text-xs">
                                    <div className="flex items-center gap-2.5 min-w-0">
                                        <span className={`w-7 h-7 rounded-full font-bold flex items-center justify-center text-[10px] shrink-0 ${
                                            isOwnerRole ? 'bg-amber-600 text-white' : 'bg-slate-900 text-amber-300'
                                        }`}>
                                            {initials}
                                        </span>
                                        <div className="truncate">
                                            <p className="font-bold text-slate-900 truncate">{m.name}</p>
                                            <p className="text-gray-400 text-[11px] truncate">{m.email}</p>
                                        </div>
                                    </div>
                                    <div className="flex items-center gap-2 shrink-0">
                                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold capitalize ${
                                            isOwnerRole ? 'badge-gold' : isManager ? 'badge-sky' : 'badge-slate'
                                        }`}>
                                            {m.role === 'viewer' ? 'Lecteur' : m.role}
                                        </span>
                                        {!isOwnerRole && (
                                            <button type="button" onClick={() => removeMember(m.email)} className="text-gray-400 hover:text-rose-600 px-1 font-bold cursor-pointer" title="Retirer">
                                                ✕
                                            </button>
                                        )}
                                    </div>
                                </div>
                            );
                        })}
                    </div>

                    <form onSubmit={addMember} className="space-y-2.5 pt-3 border-t border-amber-900/10">
                        <label className="block text-xs font-bold text-slate-800">Inviter un nouveau membre</label>
                        <div className="flex flex-wrap items-center gap-2">
                            <input type="email" required value={email} onChange={e => setEmail(e.target.value)} placeholder="email@collaborateur.fr" className="flex-1 min-w-44 bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs" />
                            <select value={role} onChange={e => setRole(e.target.value)} className="bg-white border border-amber-200 rounded-xl px-3 py-1.5 text-xs font-semibold cursor-pointer">
                                <option value="manager">Manager</option>
                                <option value="viewer">Lecteur</option>
                            </select>
                            <button type="submit" className="btn-gold-main px-4 py-1.5 rounded-full text-xs font-bold cursor-pointer">
                                + Inviter
                            </button>
                        </div>
                    </form>
                </>
            ) : (
                <p className="text-xs text-gray-600">Seul le propriétaire de l'établissement peut gérer les membres.</p>
            )}
        </div>
    );

    const activeLabel = subTabs.find(t => t.id === activeTab)?.label;

    return (
        <div className="space-y-4 w-full">
            {/* Header */}
            <div>
                <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Paramètres &amp; Membres</h1>
                <p className="text-xs text-gray-500 mt-0.5">Configurez votre établissement et gérez les accès de votre équipe</p>
            </div>

            {/* Horizontal Sub-Tabs Bar */}
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar border-b border-amber-900/10 pb-2">
                {subTabs.map(tab => {
                    const TabIcon = tab.iconComponent;
                    return (
                        <button
                            key={tab.id}
                            type="button"
                            onClick={() => setActiveTab(tab.id)}
                            className={`px-4 py-2 rounded-xl text-xs font-bold transition-all shrink-0 flex items-center gap-1.5 cursor-pointer ${
                                activeTab === tab.id
                                    ? 'bg-slate-900 text-amber-300 shadow-2xs'
                                    : 'bg-white border border-amber-200/70 text-slate-700 hover:bg-amber-50'
                            }`}
                        >
                            <TabIcon className="w-3.5 h-3.5" />
                            <span>{tab.label}</span>
                        </button>
                    );
                })}
            </div>

            {/* Two-Column Layout on Desktop (5/7 ≈ 42/58) */}
            {activeTab === 'general' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    {infoCard}
                    {teamCard}
                </div>
            )}
            {activeTab === 'team' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">{teamCard}</div>
            )}
            {!['general', 'team'].includes(activeTab) && (
                <div className="cream-card p-5 text-xs text-gray-600">
                    {activeLabel} : bientôt disponible.
                </div>
            )}

            {devmecaAdmin && (
                <div className="cream-card p-4 sm:p-5 space-y-3">
                    <h3 className="font-serif-title text-sm font-bold text-slate-900">Administration Devmeca</h3>
                    <div className="space-y-1.5">
                        {tenants.map(t => (
                            <div key={t.id} className="flex items-center justify-between p-2 rounded-lg bg-amber-50/50 border border-amber-200/60 text-xs">
                                <span className="font-bold text-slate-900">{t.name}</span>
                                <button type="button" onClick={() => toggleTenant(t)} className="btn-cream-outline px-3 py-0.5 rounded-full text-[11px] font-bold cursor-pointer">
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


const VALID_SECTIONS = ['dashboard', 'questions', 'design', 'channels', 'responses', 'clients', 'rewards', 'reputation', 'campaigns', 'settings'];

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
        const firstQ = session?.questionnaires?.find(q => q.establishment_id === id);
        if (firstQ) {
            setSelectedQuestionnaireId(firstQ.id);
            writeHash(section, firstQ.id, false);
        }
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
        return <div className="min-h-screen flex items-center justify-center text-sm font-semibold text-gray-500">Chargement de Satisfaction+...</div>;
    }
    if (session === null) {
        return <SignIn onSignedIn={() => load()} />;
    }

    const establishment = session.establishments.find(e => e.id === establishmentId) ?? session.establishments[0];
    const questionnaires = session.questionnaires.filter(q => q.establishment_id === establishment?.id);
    const canWrite = establishment && ['owner', 'manager'].includes(establishment.role);
    const publishedToken = questionnaires.find(q => q.status === 'published')?.public_token ?? null;
    const displayName = session.user?.name ?? establishment?.name ?? 'Mon compte';
    const displayInitials = displayName.split(/\s+/).filter(Boolean).slice(0, 2).map(w => w[0].toUpperCase()).join('') || 'S+';

    const navItems = [
        { id: 'dashboard', label: 'Tableau de bord', iconComponent: IconHome },
        { id: 'questions', label: 'Gérer les questions', iconComponent: IconDocumentList, count: questionnaires.length },
        { id: 'design', label: 'Personnaliser le design', iconComponent: IconPalette, ownerOnly: true },
        { id: 'channels', label: 'Choisir les canaux', iconComponent: IconShareNode },
        { id: 'responses', label: 'Avis & Commentaires', iconComponent: IconChatBubble, badge: alertCount },
        { id: 'clients', label: 'Clients & Contacts', iconComponent: IconUsers },
        { id: 'rewards', label: 'Récompenses & Coupons', iconComponent: IconCreditCard },
        { id: 'reputation', label: 'Mur d\'Avis & Modèles', iconComponent: IconStar },
        { id: 'campaigns', label: 'Campagnes & Groupe', iconComponent: IconTarget },
        { id: 'settings', label: 'Paramètres & Membres', iconComponent: IconGear },
    ];

    return (
        <div className="min-h-screen flex overflow-x-hidden">
            {/* FIXED SIDEBAR (230px) — Apple / SF Symbols luxe styling */}
            <aside className="w-57.5 sidebar-luxe shrink-0 hidden md:flex flex-col justify-between text-gray-300 text-xs">
                <div>
                    {/* Brand Logo Header */}
                    <div className="p-4 text-center border-b border-white/10">
                        <div className="flex justify-center mb-1">
                            <IconStar className="w-5 h-5 text-amber-400" filled />
                        </div>
                        <div className="font-serif-title text-lg font-bold text-white tracking-wide">
                            Satisfaction<span className="text-amber-400">+</span>
                        </div>
                        <div className="text-[8px] uppercase tracking-widest text-amber-500/80 mt-0.5">
                            ÉCOUTEZ · AMÉLIOREZ · FIDÉLISEZ
                        </div>
                    </div>

                    {/* Nav Items */}
                    <nav className="mt-3 space-y-0.5 px-2">
                        {navItems
                            .filter(item => !item.ownerOnly || establishment?.role === 'owner')
                            .map(item => {
                                const NavIcon = item.iconComponent;
                                const isActive = section === item.id;
                                return (
                                    <button
                                        key={item.id}
                                        type="button"
                                        onClick={() => navigate(item.id)}
                                        className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer ${
                                            isActive ? 'nav-item-active font-bold' : 'text-gray-300 hover:text-white hover:bg-white/5'
                                        }`}
                                    >
                                        <span className="flex items-center gap-2.5">
                                            <NavIcon className={`w-4 h-4 ${isActive ? 'text-amber-400' : 'text-gray-400'}`} />
                                            <span className="text-xs">{item.label}</span>
                                        </span>
                                        {item.count > 0 && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-amber-500/20 text-amber-300">
                                                {item.count}
                                            </span>
                                        )}
                                        {item.badge > 0 && (
                                            <span className="text-[10px] font-bold px-1.5 py-0.5 rounded-full bg-rose-500 text-white animate-pulse shadow-xs">
                                                {item.badge}
                                            </span>
                                        )}
                                    </button>
                                );
                            })}
                    </nav>
                </div>

                {/* Bottom Establishment Card */}
                <div className="p-3 border-t border-white/10 m-2 rounded-xl bg-white/5">
                    {establishment && (
                        <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                                <IconBuilding className="w-4 h-4 text-amber-400 shrink-0" />
                                <div className="min-w-0">
                                    <p className="text-xs font-bold text-white truncate">{establishment.name}</p>
                                    <p className="text-[10px] text-amber-400 capitalize">{establishment.role}</p>
                                </div>
                            </div>
                            <button
                                type="button"
                                onClick={async () => { await api('/deconnexion', {}); setSession(null); }}
                                className="text-gray-400 hover:text-rose-400 cursor-pointer p-1"
                                title="Se déconnecter"
                            >
                                ✕
                            </button>
                        </div>
                    )}
                </div>
            </aside>

            {/* MAIN APP CONTAINER */}
            <div className="flex-1 flex flex-col min-w-0 cream-dashboard-bg">
                {/* HORIZONTAL COMPACT HEADER */}
                <header className="h-14 px-4 sm:px-6 border-b border-amber-900/10 flex items-center justify-between bg-white/80 backdrop-blur-md sticky top-0 z-30">
                    {/* Left Group */}
                    <div className="flex items-center gap-2.5 min-w-0">
                        {session.establishments.length > 1 ? (
                            <select
                                value={establishment?.id ?? ''}
                                onChange={e => switchEstablishment(Number(e.target.value))}
                                className="bg-white border border-amber-200 rounded-full px-3.5 py-1 text-xs font-bold text-slate-900 shadow-2xs"
                            >
                                {session.establishments.map(est => (
                                    <option key={est.id} value={est.id}>{est.name}</option>
                                ))}
                            </select>
                        ) : (
                            <div className="flex items-center gap-2 bg-white border border-amber-200/80 rounded-full px-3 py-1 shadow-2xs min-w-0">
                                {establishment?.settings?.logo_url ? (
                                    <img src={establishment.settings.logo_url} alt="" className="w-5 h-5 rounded-full object-cover shrink-0" />
                                ) : (
                                    <IconBuilding className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                                )}
                                <span className="text-xs font-bold text-slate-900 truncate">{establishment?.name}</span>
                                {establishment?.settings?.tagline && (
                                    <span className="hidden lg:inline text-[11px] text-gray-500 border-l border-amber-200 pl-2 truncate max-w-44">
                                        {establishment.settings.tagline}
                                    </span>
                                )}
                                <span className="bg-emerald-100 text-emerald-800 text-[10px] font-bold px-2 py-0.5 rounded-full shrink-0">
                                    Actif
                                </span>
                            </div>
                        )}

                        {/* Quick Test Survey Link */}
                        {publishedToken && (
                            <a
                                href={`/q/${publishedToken}`}
                                target="_blank"
                                rel="noreferrer"
                                className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full btn-cream-outline text-xs font-bold shadow-2xs shrink-0"
                                title="Tester le questionnaire public dans un nouvel onglet"
                            >
                                <IconEye className="w-3.5 h-3.5 text-amber-600" />
                                <span>Tester</span>
                                <span className="text-[10px]">↗</span>
                            </a>
                        )}

                        {/* Urgent Alert Notification Pill */}
                        {alertCount > 0 && (
                            <button
                                type="button"
                                onClick={() => navigate('responses')}
                                className="hidden sm:flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-50 text-rose-800 text-xs font-bold border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer shrink-0"
                                title="Voir les avis critiques en attente"
                            >
                                <IconAlertTriangle className="w-3.5 h-3.5 text-rose-600" />
                                <span>{alertCount} avis à traiter</span>
                            </button>
                        )}
                    </div>

                    {/* Right Group: Notifications & User Profile */}
                    <div className="flex items-center gap-2.5 shrink-0">
                        <button
                            type="button"
                            onClick={() => navigate('responses')}
                            className="w-8 h-8 rounded-full bg-white border border-amber-200/80 text-slate-700 flex items-center justify-center hover:bg-amber-50 cursor-pointer shadow-2xs relative"
                            title="Notifications"
                        >
                            <IconBell className="w-4 h-4 text-slate-700" />
                            {alertCount > 0 && <span className="w-2 h-2 rounded-full bg-rose-500 absolute top-1 right-1" />}
                        </button>

                        <div className="flex items-center gap-2 bg-white border border-amber-200/80 rounded-full pl-1 pr-3 py-1 shadow-2xs">
                            <span className="w-6 h-6 rounded-full bg-slate-900 text-amber-300 font-bold flex items-center justify-center text-[10px]">
                                {displayInitials}
                            </span>
                            <span className="text-xs font-bold text-slate-900 hidden sm:inline">{displayName}</span>
                            <button
                                type="button"
                                onClick={async () => { await api('/deconnexion', {}); setSession(null); }}
                                className="text-gray-400 hover:text-rose-600 text-[11px] ml-1 cursor-pointer"
                                title="Déconnexion"
                            >
                                ✕
                            </button>
                        </div>
                    </div>
                </header>

                {/* MOBILE / TABLET HORIZONTAL TABS */}
                <div className="md:hidden flex items-center gap-1.5 overflow-x-auto px-3.5 py-1.5 bg-white/90 backdrop-blur-md border-b border-amber-900/10 sticky top-14 z-20 no-scrollbar">
                    {navItems
                        .filter(item => !item.ownerOnly || establishment?.role === 'owner')
                        .map(item => {
                            const TabIcon = item.iconComponent;
                            const isActive = section === item.id;
                            return (
                                <button
                                    key={item.id}
                                    type="button"
                                    onClick={() => navigate(item.id)}
                                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold shrink-0 transition-all ${
                                        isActive
                                            ? 'bg-slate-900 text-amber-300 shadow-xs'
                                            : 'bg-amber-50/50 text-slate-700 border border-amber-200/60 hover:bg-amber-100/50'
                                    }`}
                                >
                                    <TabIcon className="w-3.5 h-3.5" />
                                    <span>{item.label}</span>
                                    {item.id === 'responses' && alertCount > 0 && (
                                        <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" />
                                    )}
                                </button>
                            );
                        })}
                </div>

                {/* FULL-WIDTH FLUID CONTENT CANVAS */}
                <main className="w-full px-4 sm:px-6 lg:px-8 py-5">
                    {!establishment ? (
                        <div className="cream-card p-6 text-xs text-gray-600">Aucun établissement rattaché à ce compte.</div>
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
                    ) : section === 'rewards' ? (
                        <RewardsView establishment={establishment} questionnaires={questionnaires} canWrite={canWrite} onToast={showToast} />
                    ) : section === 'reputation' ? (
                        <ReputationView establishment={establishment} canWrite={canWrite} onToast={showToast} />
                    ) : section === 'campaigns' ? (
                        <CampaignsView establishment={establishment} questionnaires={questionnaires} canWrite={canWrite} onToast={showToast} />
                    ) : (
                        <SettingsView
                            establishment={establishment}
                            devmecaAdmin={session.devmecaAdmin}
                            onReload={() => load()}
                            onToast={showToast}
                            api={api}
                        />
                    )}
                </main>
            </div>

            {/* TOAST ALERT */}
            {toast && (
                <div className="fixed bottom-6 right-6 bg-slate-900 border border-amber-400 text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 z-50 text-xs font-semibold">
                    <IconCheck className="w-4 h-4 text-amber-400" />
                    <span>{toast}</span>
                </div>
            )}
        </div>
    );
}

createRoot(document.getElementById('app')).render(<Workspace />);

