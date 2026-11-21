import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { IconBuilding, IconCopy, IconMail, IconShareNode, IconTrash, IconWhatsApp } from '../icons';

export default function CampaignsView({ establishment, questionnaires, canWrite, onToast }) {
    const [campaigns, setCampaigns] = useState([]);
    const [benchmark, setBenchmark] = useState([]);
    const [busy, setBusy] = useState(false);

    const [form, setForm] = useState({
        name: '',
        questionnaire_id: questionnaires[0]?.id ?? '',
        channel: 'whatsapp',
        message: 'Bonjour ! Votre avis compte énormément pour nous. Prenez 30 secondes pour nous noter :',
        sent_count: 1,
    });

    function load() {
        if (!establishment) return;
        api(`/etablissements/${establishment.id}/campagnes`).then(setCampaigns).catch(() => {});
        api('/groupe/benchmark').then(setBenchmark).catch(() => {});
    }

    useEffect(() => { load(); }, [establishment?.id]);

    async function createCampaign(e) {
        e.preventDefault();
        if (!form.name.trim()) return;
        setBusy(true);
        try {
            await api(`/etablissements/${establishment.id}/campagnes`, {
                name: form.name.trim(),
                questionnaire_id: form.questionnaire_id ? Number(form.questionnaire_id) : null,
                channel: form.channel,
                message: form.message,
                sent_count: Number(form.sent_count) || 0,
            });
            setForm(prev => ({ ...prev, name: '' }));
            load();
            onToast?.('Campagne créée !');
        } catch (err) {
            onToast?.(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function deleteCampaign(id) {
        try {
            await api(`/etablissements/${establishment.id}/campagnes/${id}`, undefined, 'DELETE');
            load();
            onToast?.('Campagne supprimée.');
        } catch (err) {
            onToast?.(err.message);
        }
    }

    return (
        <div className="space-y-4">
            <div>
                <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Campagnes &amp; Multi-Sites</h1>
                <p className="text-xs text-gray-500 mt-0.5">Sollicitez vos clients récents par WhatsApp/Email et comparez vos établissements</p>
            </div>

            {benchmark.length > 1 && (
                <div className="cream-card p-5 space-y-3">
                    <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2 flex items-center gap-2">
                        <IconBuilding className="w-4 h-4 text-amber-600" />
                        <span>Benchmark Groupe ({benchmark.length} établissements)</span>
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                        {benchmark.map(b => (
                            <div key={b.id} className="p-3.5 rounded-xl bg-white border border-amber-200/70 space-y-1.5 text-xs">
                                <div className="flex items-center justify-between">
                                    <span className="font-bold text-slate-900 truncate">{b.name}</span>
                                    <span className="badge-gold px-2 py-0.5 rounded-full text-[10px] font-bold capitalize">{b.role}</span>
                                </div>
                                <div className="flex items-center justify-between text-[11px] text-gray-600 pt-1">
                                    <span>{b.total_submissions} avis</span>
                                    <span className="font-bold text-emerald-700">{b.positive_rate != null ? `${b.positive_rate}% positifs` : '—'}</span>
                                    {b.critical_pending > 0 && <span className="badge-rose px-1.5 py-0.5 rounded-full font-bold">{b.critical_pending} alertes</span>}
                                </div>
                            </div>
                        ))}
                    </div>
                </div>
            )}

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {canWrite && (
                    <form onSubmit={createCampaign} className="lg:col-span-5 cream-card p-5 space-y-3">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2 flex items-center gap-2">
                            <IconShareNode className="w-4 h-4 text-amber-600" />
                            <span>Nouvelle campagne d'invitation</span>
                        </h2>
                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Nom de la campagne *</label>
                            <input
                                type="text"
                                required
                                value={form.name}
                                onChange={e => setForm({ ...form, name: e.target.value })}
                                placeholder="Ex: Relance clients Novembre"
                                className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                            />
                        </div>
                        <div className="grid grid-cols-2 gap-2.5">
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Canal</label>
                                <select
                                    value={form.channel}
                                    onChange={e => setForm({ ...form, channel: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                >
                                    <option value="whatsapp">WhatsApp</option>
                                    <option value="email">Email</option>
                                    <option value="sms">SMS</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Destinataires estimés</label>
                                <input
                                    type="number"
                                    min={1}
                                    value={form.sent_count}
                                    onChange={e => setForm({ ...form, sent_count: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                />
                            </div>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Questionnaire</label>
                            <select
                                value={form.questionnaire_id}
                                onChange={e => setForm({ ...form, questionnaire_id: e.target.value })}
                                className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                            >
                                {questionnaires.map(q => (
                                    <option key={q.id} value={q.id}>{q.draft_title ?? q.title}</option>
                                ))}
                            </select>
                        </div>
                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Message d'accompagnement</label>
                            <textarea
                                rows={3}
                                value={form.message}
                                onChange={e => setForm({ ...form, message: e.target.value })}
                                className="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs resize-none"
                            />
                        </div>
                        <button type="submit" disabled={busy} className="w-full btn-gold-main py-2 rounded-full text-xs font-bold cursor-pointer">
                            + Lancer la campagne
                        </button>
                    </form>
                )}

                <div className={`${canWrite ? 'lg:col-span-7' : 'lg:col-span-12'} cream-card p-5 space-y-3`}>
                    <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                        Campagnes actives ({campaigns.length})
                    </h2>
                    {campaigns.length === 0 ? (
                        <p className="text-xs text-gray-500 py-6 text-center">Aucune campagne lancée pour le moment.</p>
                    ) : (
                        <div className="space-y-2.5">
                            {campaigns.map(c => {
                                const trackedUrl = c.public_token
                                    ? `${window.location.origin}/q/${c.public_token}?src=camp-${c.id}`
                                    : null;
                                const waUrl = trackedUrl
                                    ? `https://api.whatsapp.com/send?text=${encodeURIComponent(`${c.message || 'Donnez votre avis :'} ${trackedUrl}`)}`
                                    : null;
                                const mailUrl = trackedUrl
                                    ? `mailto:?subject=${encodeURIComponent(c.name)}&body=${encodeURIComponent(`${c.message || ''}\n\n${trackedUrl}`)}`
                                    : null;
                                return (
                                    <div key={c.id} className="p-3.5 rounded-xl bg-white border border-amber-200/70 space-y-2 text-xs">
                                        <div className="flex items-center justify-between gap-2">
                                            <div>
                                                <p className="font-bold text-slate-900">{c.name}</p>
                                                <p className="text-[11px] text-gray-500">{c.questionnaire_title || 'Questionnaire'} · {c.sent_count} cibles</p>
                                            </div>
                                            <div className="flex items-center gap-1.5">
                                                <span className="badge-emerald px-2 py-0.5 rounded-full text-[10px] font-bold uppercase">{c.channel}</span>
                                                {canWrite && (
                                                    <button type="button" onClick={() => deleteCampaign(c.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer p-1">
                                                        <IconTrash className="w-3.5 h-3.5" />
                                                    </button>
                                                )}
                                            </div>
                                        </div>
                                        {trackedUrl && (
                                            <div className="flex flex-wrap items-center gap-2 pt-1.5 border-t border-amber-100">
                                                <button
                                                    type="button"
                                                    onClick={() => {
                                                        navigator.clipboard?.writeText(trackedUrl);
                                                        onToast?.('Lien traqué copié !');
                                                    }}
                                                    className="btn-cream-outline px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                                                >
                                                    <IconCopy className="w-3 h-3 text-amber-600" />
                                                    <span>Copier lien traqué</span>
                                                </button>
                                                {waUrl && (
                                                    <a href={waUrl} target="_blank" rel="noreferrer" className="px-2.5 py-1 rounded-full bg-[#25D366] text-white text-[11px] font-bold flex items-center gap-1">
                                                        <IconWhatsApp className="w-3 h-3" />
                                                        <span>Envoyer WhatsApp</span>
                                                    </a>
                                                )}
                                                {mailUrl && (
                                                    <a href={mailUrl} className="btn-cream-outline px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1">
                                                        <IconMail className="w-3 h-3 text-amber-600" />
                                                        <span>Ouvrir Email</span>
                                                    </a>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                );
                            })}
                        </div>
                    )}
                </div>
            </div>
        </div>
    );
}
