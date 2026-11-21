import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { IconCheck, IconCreditCard, IconStar, IconTrash } from '../icons';

export default function RewardsView({ establishment, questionnaires, canWrite, onToast }) {
    const [data, setData] = useState({ rewards: [], recent_codes: [] });
    const [busy, setBusy] = useState(false);

    const [form, setForm] = useState({
        title: '',
        description: '',
        questionnaire_id: '',
        expires_in_days: 30,
        min_rating: 4,
    });

    const [couponInput, setCouponInput] = useState('');
    const [redeemResult, setRedeemResult] = useState(null);

    function load() {
        if (!establishment) return;
        api(`/etablissements/${establishment.id}/recompenses`)
            .then(setData)
            .catch(err => onToast?.(err.message));
    }

    useEffect(() => { load(); }, [establishment?.id]);

    async function createReward(e) {
        e.preventDefault();
        if (!form.title.trim()) return;
        setBusy(true);
        try {
            await api(`/etablissements/${establishment.id}/recompenses`, {
                title: form.title.trim(),
                description: form.description.trim() || null,
                questionnaire_id: form.questionnaire_id ? Number(form.questionnaire_id) : null,
                expires_in_days: Number(form.expires_in_days) || 30,
                min_rating: form.min_rating ? Number(form.min_rating) : null,
                active: true,
            });
            setForm({ title: '', description: '', questionnaire_id: '', expires_in_days: 30, min_rating: 4 });
            load();
            onToast?.('Récompense créée et activée !');
        } catch (err) {
            onToast?.(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function deleteReward(id) {
        try {
            await api(`/etablissements/${establishment.id}/recompenses/${id}`, undefined, 'DELETE');
            load();
            onToast?.('Récompense supprimée.');
        } catch (err) {
            onToast?.(err.message);
        }
    }

    async function handleRedeem(e) {
        e.preventDefault();
        if (!couponInput.trim()) return;
        setBusy(true);
        setRedeemResult(null);
        try {
            const res = await api(`/etablissements/${establishment.id}/coupons/valider`, { code: couponInput.trim() });
            setRedeemResult(res);
            setCouponInput('');
            load();
            onToast?.('Coupon validé en caisse !');
        } catch (err) {
            setRedeemResult({ valid: false, message: err.message });
        } finally {
            setBusy(false);
        }
    }

    return (
        <div className="space-y-4">
            <div>
                <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Récompenses &amp; Coupons</h1>
                <p className="text-xs text-gray-500 mt-0.5">Boostez le taux de réponse en offrant un coupon unique en fin de questionnaire</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Guichet de validation caisse */}
                <div className="lg:col-span-5 space-y-4">
                    <form onSubmit={handleRedeem} className="cream-card p-5 space-y-3.5 border-amber-300">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 flex items-center gap-2 border-b border-amber-900/10 pb-2">
                            <IconCreditCard className="w-4 h-4 text-amber-600" />
                            <span>Guichet de validation en caisse</span>
                        </h2>
                        <p className="text-[11px] text-gray-500">
                            Saisissez le code présenté par le client (ex. <span className="font-mono font-bold">SAT-7K4M9</span>) pour vérifier sa validité et le marquer comme utilisé.
                        </p>
                        <div className="flex items-center gap-2">
                            <input
                                type="text"
                                value={couponInput}
                                onChange={e => setCouponInput(e.target.value.toUpperCase())}
                                placeholder="SAT-XXXXXX"
                                className="flex-1 bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-mono font-bold uppercase focus:outline-none focus:border-amber-500"
                            />
                            <button type="submit" disabled={busy || !canWrite} className="btn-gold-main px-4 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0">
                                Valider
                            </button>
                        </div>
                        {redeemResult && (
                            <div className={`p-3 rounded-xl text-xs border ${
                                redeemResult.valid
                                    ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                                    : 'bg-rose-50 border-rose-200 text-rose-900'
                            }`}>
                                <p className="font-bold">{redeemResult.message}</p>
                                {redeemResult.reward_title && <p className="text-[11px] mt-0.5">Offre : {redeemResult.reward_title}</p>}
                            </div>
                        )}
                    </form>

                    {canWrite && (
                        <form onSubmit={createReward} className="cream-card p-5 space-y-3">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                                Créer une récompense
                            </h2>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Titre du cadeau *</label>
                                <input
                                    type="text"
                                    required
                                    value={form.title}
                                    onChange={e => setForm({ ...form, title: e.target.value })}
                                    placeholder="Ex: Café offert ou -10% sur l'addition"
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Conditions (optionnel)</label>
                                <input
                                    type="text"
                                    value={form.description}
                                    onChange={e => setForm({ ...form, description: e.target.value })}
                                    placeholder="Valable lors de votre prochaine visite"
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                <div>
                                    <label className="block text-xs font-bold text-slate-800 mb-1">Validité (jours)</label>
                                    <input
                                        type="number"
                                        min={1}
                                        max={365}
                                        value={form.expires_in_days}
                                        onChange={e => setForm({ ...form, expires_in_days: e.target.value })}
                                        className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                    />
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-800 mb-1">Note min. (étoiles)</label>
                                    <select
                                        value={form.min_rating}
                                        onChange={e => setForm({ ...form, min_rating: e.target.value })}
                                        className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                    >
                                        <option value="">Toutes notes</option>
                                        <option value="3">≥ 3 ★</option>
                                        <option value="4">≥ 4 ★ (Recommandé)</option>
                                        <option value="5">5 ★ uniquement</option>
                                    </select>
                                </div>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Questionnaire cible</label>
                                <select
                                    value={form.questionnaire_id}
                                    onChange={e => setForm({ ...form, questionnaire_id: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                >
                                    <option value="">Tous les questionnaires</option>
                                    {questionnaires.map(q => (
                                        <option key={q.id} value={q.id}>{q.draft_title ?? q.title}</option>
                                    ))}
                                </select>
                            </div>
                            <button type="submit" disabled={busy} className="w-full btn-gold-main py-2 rounded-full text-xs font-bold cursor-pointer">
                                + Activer cette récompense
                            </button>
                        </form>
                    )}
                </div>

                {/* Liste des offres & coupons émis */}
                <div className="lg:col-span-7 space-y-4">
                    <div className="cream-card p-5 space-y-3">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Offres actives ({data.rewards.length})
                        </h2>
                        {data.rewards.length === 0 ? (
                            <p className="text-xs text-gray-500 py-4 text-center">Aucune récompense configurée pour le moment.</p>
                        ) : (
                            <div className="space-y-2">
                                {data.rewards.map(r => (
                                    <div key={r.id} className="p-3 rounded-xl bg-white border border-amber-200/70 flex items-center justify-between gap-3 text-xs">
                                        <div className="min-w-0">
                                            <p className="font-bold text-slate-900 flex items-center gap-1.5">
                                                <IconStar className="w-3.5 h-3.5 text-amber-500" filled />
                                                <span>{r.title}</span>
                                            </p>
                                            {r.description && <p className="text-[11px] text-gray-500 mt-0.5">{r.description}</p>}
                                            <div className="flex items-center gap-2 mt-1 text-[10px] text-gray-500">
                                                <span className="badge-gold px-2 py-0.5 rounded-full font-bold">Validité {r.expires_in_days}j</span>
                                                {r.min_rating && <span className="badge-emerald px-2 py-0.5 rounded-full font-bold">Note ≥ {r.min_rating}★</span>}
                                                <span>{r.questionnaire_title || 'Tous questionnaires'}</span>
                                            </div>
                                        </div>
                                        {canWrite && (
                                            <button
                                                type="button"
                                                onClick={() => deleteReward(r.id)}
                                                className="text-rose-500 hover:bg-rose-50 p-1.5 rounded-lg cursor-pointer"
                                                title="Supprimer"
                                            >
                                                <IconTrash className="w-4 h-4" />
                                            </button>
                                        )}
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>

                    <div className="cream-card p-5 space-y-3">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Derniers coupons délivrés ({data.recent_codes.length})
                        </h2>
                        {data.recent_codes.length === 0 ? (
                            <p className="text-xs text-gray-500 py-4 text-center">Les codes générés après soumission apparaîtront ici.</p>
                        ) : (
                            <div className="overflow-x-auto">
                                <table className="w-full text-left text-xs">
                                    <thead className="bg-amber-50/70 text-slate-800 border-b border-amber-200/70">
                                        <tr>
                                            <th className="px-3 py-2 font-bold">Code</th>
                                            <th className="px-3 py-2 font-bold">Offre</th>
                                            <th className="px-3 py-2 font-bold">Expiration</th>
                                            <th className="px-3 py-2 font-bold text-right">Statut</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-amber-900/10">
                                        {data.recent_codes.map(c => (
                                            <tr key={c.id}>
                                                <td className="px-3 py-2 font-mono font-bold text-slate-900">{c.code}</td>
                                                <td className="px-3 py-2 text-slate-700">{c.reward_title}</td>
                                                <td className="px-3 py-2 text-gray-500 text-[11px]">{String(c.expires_at ?? '').slice(0, 10)}</td>
                                                <td className="px-3 py-2 text-right">
                                                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                                                        c.status === 'redeemed' ? 'badge-emerald' : c.status === 'expired' ? 'badge-rose' : 'badge-gold'
                                                    }`}>
                                                        {c.status === 'redeemed' ? 'Utilisé' : c.status === 'expired' ? 'Expiré' : 'Actif'}
                                                    </span>
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
