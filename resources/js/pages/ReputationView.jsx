import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { IconChatBubble, IconCopy, IconEye, IconStar, IconTrash } from '../icons';

export default function ReputationView({ establishment, canWrite, onToast }) {
    const [featured, setFeatured] = useState([]);
    const [templates, setTemplates] = useState([]);
    const [busy, setBusy] = useState(false);

    const [tplForm, setTplForm] = useState({
        title: '',
        channel: 'whatsapp',
        body: 'Bonjour {prenom}, merci pour votre retour concernant {etablissement}. Nous restons à votre écoute !',
    });

    const embedUrl = establishment ? `${window.location.origin}/embed/${establishment.id}` : '';
    const embedSnippet = `<iframe src="${embedUrl}" width="100%" height="420" style="border:0;border-radius:16px;overflow:hidden;" loading="lazy"></iframe>`;

    function load() {
        if (!establishment) return;
        api(`/etablissements/${establishment.id}/featured`).then(setFeatured).catch(() => {});
        api(`/etablissements/${establishment.id}/modeles-reponses`).then(setTemplates).catch(() => {});
    }

    useEffect(() => { load(); }, [establishment?.id]);

    async function saveTemplate(e) {
        e.preventDefault();
        if (!tplForm.title.trim() || !tplForm.body.trim()) return;
        setBusy(true);
        try {
            await api(`/etablissements/${establishment.id}/modeles-reponses`, tplForm);
            setTplForm({ title: '', channel: 'whatsapp', body: '' });
            load();
            onToast?.('Modèle de réponse enregistré.');
        } catch (err) {
            onToast?.(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function deleteTemplate(id) {
        try {
            await api(`/etablissements/${establishment.id}/modeles-reponses/${id}`, undefined, 'DELETE');
            load();
            onToast?.('Modèle supprimé.');
        } catch (err) {
            onToast?.(err.message);
        }
    }

    async function removeFeatured(submissionId) {
        try {
            await api(`/reponses/${submissionId}/featured`, { is_featured: false });
            load();
            onToast?.('Avis retiré du Mur public.');
        } catch (err) {
            onToast?.(err.message);
        }
    }

    return (
        <div className="space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                    <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Mur d'Avis &amp; Modèles</h1>
                    <p className="text-xs text-gray-500 mt-0.5">Intégrez vos meilleurs avis vérifiés sur votre site web et préparez vos réponses rapides</p>
                </div>
                {embedUrl && (
                    <a
                        href={embedUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="btn-cream-outline px-4 py-1.5 rounded-full text-xs font-bold flex items-center gap-1.5 self-start sm:self-auto"
                    >
                        <IconEye className="w-3.5 h-3.5 text-amber-600" />
                        <span>Ouvrir le Mur public ↗</span>
                    </a>
                )}
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                {/* Colonne gauche : Widget Embed + Avis sélectionnés */}
                <div className="lg:col-span-7 space-y-4">
                    <div className="cream-card p-5 space-y-3">
                        <div className="flex items-center justify-between border-b border-amber-900/10 pb-2">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900">Code d'intégration site web (Widget)</h2>
                            <button
                                type="button"
                                onClick={() => {
                                    navigator.clipboard?.writeText(embedSnippet);
                                    onToast?.('Code iframe copié !');
                                }}
                                className="btn-gold-main px-3 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 cursor-pointer"
                            >
                                <IconCopy className="w-3 h-3" />
                                <span>Copier le code</span>
                            </button>
                        </div>
                        <pre className="p-3 rounded-xl bg-slate-900 text-amber-200 text-[11px] overflow-x-auto font-mono">
                            {embedSnippet}
                        </pre>
                    </div>

                    <div className="cream-card p-5 space-y-3">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Avis mis en avant ({featured.length})
                        </h2>
                        {featured.length === 0 ? (
                            <p className="text-xs text-gray-500 py-6 text-center">
                                Aucun avis sélectionné. Rendez-vous dans <strong>Avis &amp; Commentaires</strong> et cliquez sur <strong>★ Mur d'avis</strong> sur vos meilleurs retours.
                            </p>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {featured.map(rev => (
                                    <div key={rev.id} className="p-3.5 rounded-xl bg-white border border-amber-200/70 space-y-2 text-xs flex flex-col justify-between">
                                        <div>
                                            <div className="flex items-center justify-between">
                                                <div className="flex items-center gap-0.5 text-amber-500">
                                                    {Array.from({ length: rev.rating }).map((_, i) => (
                                                        <IconStar key={i} className="w-3 h-3 text-amber-500" filled />
                                                    ))}
                                                </div>
                                                {canWrite && (
                                                    <button
                                                        type="button"
                                                        onClick={() => removeFeatured(rev.id)}
                                                        className="text-gray-400 hover:text-rose-600 cursor-pointer text-[11px]"
                                                        title="Retirer du mur"
                                                    >
                                                        ✕
                                                    </button>
                                                )}
                                            </div>
                                            <p className="text-slate-700 italic mt-1.5 line-clamp-3">« {rev.text} »</p>
                                        </div>
                                        <div className="flex items-center justify-between text-[10px] text-gray-400 pt-1 border-t border-amber-100">
                                            <span className="font-bold text-slate-700">{rev.author}</span>
                                            <span>{rev.date}</span>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        )}
                    </div>
                </div>

                {/* Colonne droite : Modèles de réponses rapides */}
                <div className="lg:col-span-5 space-y-4">
                    {canWrite && (
                        <form onSubmit={saveTemplate} className="cream-card p-5 space-y-3">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2 flex items-center gap-1.5">
                                <IconChatBubble className="w-4 h-4 text-amber-600" />
                                <span>Nouveau modèle de réponse rapide</span>
                            </h2>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Nom du modèle *</label>
                                <input
                                    type="text"
                                    required
                                    value={tplForm.title}
                                    onChange={e => setTplForm({ ...tplForm, title: e.target.value })}
                                    placeholder="Ex: Excuse avis critique / Remerciement 5★"
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Canal</label>
                                <select
                                    value={tplForm.channel}
                                    onChange={e => setTplForm({ ...tplForm, channel: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3 py-2 text-xs"
                                >
                                    <option value="whatsapp">WhatsApp</option>
                                    <option value="email">Email</option>
                                </select>
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Message (variables : {'{prenom}'}, {'{etablissement}'}) *</label>
                                <textarea
                                    rows={3}
                                    required
                                    value={tplForm.body}
                                    onChange={e => setTplForm({ ...tplForm, body: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl p-2.5 text-xs resize-none"
                                />
                            </div>
                            <button type="submit" disabled={busy} className="w-full btn-gold-main py-2 rounded-full text-xs font-bold cursor-pointer">
                                + Enregistrer le modèle
                            </button>
                        </form>
                    )}

                    <div className="cream-card p-5 space-y-2.5">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Modèles enregistrés ({templates.length})
                        </h2>
                        {templates.length === 0 ? (
                            <p className="text-xs text-gray-500 py-4 text-center">Aucun modèle enregistré.</p>
                        ) : (
                            templates.map(t => (
                                <div key={t.id} className="p-3 rounded-xl bg-white border border-amber-200/70 space-y-1 text-xs">
                                    <div className="flex items-center justify-between">
                                        <span className="font-bold text-slate-900">{t.title}</span>
                                        <div className="flex items-center gap-1.5">
                                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${t.channel === 'whatsapp' ? 'badge-emerald' : 'badge-sky'}`}>
                                                {t.channel}
                                            </span>
                                            {canWrite && (
                                                <button type="button" onClick={() => deleteTemplate(t.id)} className="text-rose-500 hover:text-rose-700 cursor-pointer">
                                                    <IconTrash className="w-3.5 h-3.5" />
                                                </button>
                                            )}
                                        </div>
                                    </div>
                                    <p className="text-[11px] text-gray-600 leading-relaxed">{t.body}</p>
                                </div>
                            ))
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
