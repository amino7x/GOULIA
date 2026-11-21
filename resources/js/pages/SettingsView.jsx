import { useEffect, useState } from 'react';
import {
    IconBell,
    IconBuilding,
    IconCheck,
    IconCopy,
    IconCreditCard,
    IconGear,
    IconLock,
    IconMail,
    IconPhone,
    IconShareNode,
    IconShieldCheck,
    IconStar,
    IconTrash,
    IconUsers,
} from '../icons';

export default function SettingsView({ establishment, devmecaAdmin, onReload, onToast, api }) {
    const [activeTab, setActiveTab] = useState('general');
    const [members, setMembers] = useState([]);
    const [usage, setUsage] = useState({ responses_this_month: 0, total_responses: 0 });
    const [tenants, setTenants] = useState([]);
    const [busy, setBusy] = useState(false);

    // Général
    const [general, setGeneral] = useState({
        name: establishment?.name ?? '',
        contact_email: establishment?.settings?.contact_email ?? '',
        phone: establishment?.settings?.phone ?? '',
        address: establishment?.settings?.address ?? '',
        timezone: establishment?.settings?.timezone ?? 'Europe/Paris',
        currency: establishment?.settings?.currency ?? 'EUR (€)',
    });

    // Équipe
    const [inviteEmail, setInviteEmail] = useState('');
    const [inviteRole, setInviteRole] = useState('manager');

    // Notifications
    const [notifications, setNotifications] = useState({
        alert_negative_enabled: true,
        alert_threshold: 2,
        alert_emails: '',
        digest_frequency: 'daily',
        sms_alerts_enabled: false,
        sms_phone: '',
        sound_enabled: true,
    });

    // Intégrations
    const [integrations, setIntegrations] = useState({
        google_redirect_enabled: false,
        google_min_rating: 4,
        google_place_id: '',
        google_review_url: '',
        webhook_enabled: false,
        webhook_url: '',
        api_key: '',
    });

    // Sécurité
    const [passwords, setPasswords] = useState({
        current_password: '',
        password: '',
        password_confirmation: '',
    });
    const [securityPrefs, setSecurityPrefs] = useState({
        two_factor_enabled: false,
        session_timeout_minutes: 120,
    });
    const [auditLogs, setAuditLogs] = useState([]);

    useEffect(() => {
        if (!establishment || establishment.role !== 'owner') return;
        let active = true;
        api(`/etablissements/${establishment.id}/audit-logs`)
            .then(logs => { if (active) setAuditLogs(logs ?? []); })
            .catch(() => {});
        api(`/etablissements/${establishment.id}/parametres`)
            .then(data => {
                if (!active) return;
                const s = data.settings ?? {};
                setMembers(data.members ?? []);
                setUsage(data.usage ?? { responses_this_month: 0, total_responses: 0 });
                setGeneral({
                    name: data.name ?? establishment.name,
                    contact_email: s.contact_email ?? '',
                    phone: s.phone ?? '',
                    address: s.address ?? '',
                    timezone: s.timezone ?? 'Europe/Paris',
                    currency: s.currency ?? 'EUR (€)',
                });
                if (s.notifications) setNotifications(prev => ({ ...prev, ...s.notifications }));
                if (s.integrations) setIntegrations(prev => ({ ...prev, ...s.integrations }));
                if (s.security_prefs) setSecurityPrefs(prev => ({ ...prev, ...s.security_prefs }));
            })
            .catch(() => {});
        return () => { active = false; };
    }, [establishment?.id, establishment?.role]);

    useEffect(() => {
        if (!devmecaAdmin) return;
        api('/devmeca').then(setTenants).catch(() => {});
    }, [devmecaAdmin]);

    async function saveSection(payload, successMsg) {
        setBusy(true);
        try {
            await api(`/etablissements/${establishment.id}/parametres`, payload);
            await onReload();
            onToast(successMsg);
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function addOrUpdateMember(e) {
        e.preventDefault();
        if (!inviteEmail.trim()) return;
        setBusy(true);
        try {
            await api(`/etablissements/${establishment.id}/membres`, {
                email: inviteEmail.trim(),
                role: inviteRole,
            });
            setInviteEmail('');
            const updated = await api(`/etablissements/${establishment.id}/parametres`);
            setMembers(updated.members ?? []);
            onToast('Membre ajouté ou mis à jour.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function changeMemberRole(userEmail, nextRole) {
        setBusy(true);
        try {
            await api(`/etablissements/${establishment.id}/membres`, {
                email: userEmail,
                role: nextRole,
            });
            const updated = await api(`/etablissements/${establishment.id}/parametres`);
            setMembers(updated.members ?? []);
            onToast(nextRole === 'remove' ? 'Membre retiré.' : 'Rôle mis à jour.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function updatePassword(e) {
        e.preventDefault();
        setBusy(true);
        try {
            await api('/securite/mot-de-passe', passwords);
            setPasswords({ current_password: '', password: '', password_confirmation: '' });
            onToast('Mot de passe mis à jour avec succès.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
        }
    }

    async function revokeOtherSessions() {
        setBusy(true);
        try {
            await api('/securite/sessions', {});
            onToast('Toutes les autres sessions actives ont été déconnectées.');
        } catch (err) {
            onToast(err.message);
        } finally {
            setBusy(false);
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

    function generateApiKey() {
        const key = 'sat_' + crypto.randomUUID().replace(/-/g, '');
        setIntegrations(prev => ({ ...prev, api_key: key }));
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

    return (
        <div className="space-y-4">
            {/* Header */}
            <div>
                <h1 className="font-serif-title text-2xl font-bold text-slate-900 tracking-tight">Paramètres &amp; Membres</h1>
                <p className="text-xs text-gray-500 mt-0.5">Configurez votre établissement, vos intégrations et les accès de votre équipe</p>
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

            {!isOwner && activeTab !== 'security' && (
                <div className="cream-card p-5 text-xs text-amber-900 bg-amber-50/70">
                    Seul le propriétaire (Owner) de l'établissement peut modifier ces paramètres. Vous pouvez toutefois gérer la sécurité de votre compte dans l'onglet <strong>Sécurité</strong>.
                </div>
            )}

            {/* 1. GÉNÉRAL */}
            {activeTab === 'general' && isOwner && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <form
                        onSubmit={e => {
                            e.preventDefault();
                            saveSection(general, 'Informations générales enregistrées.');
                        }}
                        className="lg:col-span-7 cream-card p-5 space-y-4"
                    >
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Informations de l'établissement
                        </h2>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div className="sm:col-span-2">
                                <label className="block text-xs font-bold text-slate-800 mb-1">Nom de l'établissement *</label>
                                <input
                                    type="text"
                                    required
                                    maxLength={160}
                                    value={general.name}
                                    onChange={e => setGeneral({ ...general, name: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Email de contact</label>
                                <input
                                    type="email"
                                    value={general.contact_email}
                                    onChange={e => setGeneral({ ...general, contact_email: e.target.value })}
                                    placeholder="contact@etablissement.fr"
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-amber-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Téléphone</label>
                                <input
                                    type="text"
                                    value={general.phone}
                                    onChange={e => setGeneral({ ...general, phone: e.target.value })}
                                    placeholder="+33 1 23 45 67 89"
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-amber-500"
                                />
                            </div>
                            <div className="sm:col-span-2">
                                <label className="block text-xs font-bold text-slate-800 mb-1">Adresse &amp; Ville</label>
                                <input
                                    type="text"
                                    value={general.address}
                                    onChange={e => setGeneral({ ...general, address: e.target.value })}
                                    placeholder="12 rue de la Paix, 75002 Paris"
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-amber-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Fuseau horaire *</label>
                                <input
                                    type="text"
                                    required
                                    value={general.timezone}
                                    onChange={e => setGeneral({ ...general, timezone: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-amber-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Devise</label>
                                <select
                                    value={general.currency}
                                    onChange={e => setGeneral({ ...general, currency: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                                >
                                    <option value="EUR (€)">EUR (€)</option>
                                    <option value="MAD (DH)">MAD (DH)</option>
                                    <option value="USD ($)">USD ($)</option>
                                    <option value="CHF">CHF</option>
                                </select>
                            </div>
                        </div>

                        <div className="pt-2 flex justify-end">
                            <button type="submit" disabled={busy} className="btn-gold-main px-5 py-2 rounded-full text-xs font-bold cursor-pointer">
                                Enregistrer les modifications
                            </button>
                        </div>
                    </form>

                    <div className="lg:col-span-5 cream-card p-5 space-y-3">
                        <h3 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Résumé de l'espace
                        </h3>
                        <div className="space-y-2.5 text-xs">
                            <div className="flex items-center justify-between p-3 rounded-xl bg-amber-50/60 border border-amber-200/70">
                                <span className="text-gray-600 flex items-center gap-2"><IconBuilding className="w-4 h-4 text-amber-600" /> Statut</span>
                                <span className="badge-emerald px-2.5 py-0.5 rounded-full text-[10px] font-bold">Actif</span>
                            </div>
                            <div className="flex items-center justify-between p-3 rounded-xl bg-white border border-amber-200/70">
                                <span className="text-gray-600 flex items-center gap-2"><IconUsers className="w-4 h-4 text-amber-600" /> Membres actifs</span>
                                <span className="font-bold text-slate-900">{members.length}</span>
                            </div>
                            <div className="flex items-center justify-between p-3 rounded-xl bg-white border border-amber-200/70">
                                <span className="text-gray-600 flex items-center gap-2"><IconStar className="w-4 h-4 text-amber-600" /> Réponses collectées</span>
                                <span className="font-bold text-slate-900">{usage.total_responses}</span>
                            </div>
                        </div>
                    </div>
                </div>
            )}

            {/* 2. ÉQUIPE */}
            {activeTab === 'team' && isOwner && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <div className="lg:col-span-7 cream-card p-5 space-y-4">
                        <div className="flex items-center justify-between border-b border-amber-900/10 pb-2">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900">
                                Membres de l'équipe ({members.length})
                            </h2>
                        </div>

                        <div className="space-y-2">
                            {members.map(m => {
                                const initials = m.name.slice(0, 2).toUpperCase();
                                const isOwnerRole = m.role === 'owner';
                                return (
                                    <div key={m.id} className="flex items-center justify-between p-3 rounded-xl bg-white border border-amber-200/70 text-xs gap-2">
                                        <div className="flex items-center gap-2.5 min-w-0">
                                            <span className={`w-8 h-8 rounded-full font-bold flex items-center justify-center text-[11px] shrink-0 ${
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
                                            {isOwnerRole ? (
                                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold badge-gold">
                                                    Propriétaire
                                                </span>
                                            ) : (
                                                <>
                                                    <select
                                                        value={m.role}
                                                        disabled={busy}
                                                        onChange={e => changeMemberRole(m.email, e.target.value)}
                                                        className="bg-amber-50/70 border border-amber-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-800 cursor-pointer"
                                                    >
                                                        <option value="manager">Manager</option>
                                                        <option value="viewer">Lecteur</option>
                                                    </select>
                                                    <button
                                                        type="button"
                                                        disabled={busy}
                                                        onClick={() => changeMemberRole(m.email, 'remove')}
                                                        className="p-1.5 rounded-lg text-rose-600 hover:bg-rose-50 cursor-pointer"
                                                        title="Retirer ce membre"
                                                    >
                                                        <IconTrash className="w-3.5 h-3.5" />
                                                    </button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                );
                            })}
                        </div>
                    </div>

                    <div className="lg:col-span-5 space-y-4">
                        <form onSubmit={addOrUpdateMember} className="cream-card p-5 space-y-3.5">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                                Inviter un collaborateur
                            </h2>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Adresse email *</label>
                                <input
                                    type="email"
                                    required
                                    value={inviteEmail}
                                    onChange={e => setInviteEmail(e.target.value)}
                                    placeholder="collegue@etablissement.fr"
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-amber-500"
                                />
                            </div>
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Rôle attribué</label>
                                <select
                                    value={inviteRole}
                                    onChange={e => setInviteRole(e.target.value)}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-semibold focus:outline-none focus:border-amber-500"
                                >
                                    <option value="manager">Manager (questionnaires, avis, canaux)</option>
                                    <option value="viewer">Lecteur (consultation &amp; exports)</option>
                                </select>
                            </div>
                            <button type="submit" disabled={busy} className="w-full btn-gold-main py-2 rounded-full text-xs font-bold cursor-pointer">
                                + Ajouter à l'équipe
                            </button>
                        </form>

                        <div className="cream-card p-4 space-y-2 text-[11px] text-gray-600">
                            <p className="font-bold text-slate-900 text-xs">Permissions par rôle</p>
                            <p><strong className="text-amber-700">Propriétaire :</strong> accès complet, marque blanche, paramètres, facturation et équipe.</p>
                            <p><strong className="text-sky-700">Manager :</strong> création/édition des questionnaires, diffusion et traitement des avis.</p>
                            <p><strong className="text-slate-700">Lecteur :</strong> lecture seule du tableau de bord, avis et clients.</p>
                        </div>
                    </div>
                </div>
            )}

            {/* 3. NOTIFICATIONS */}
            {activeTab === 'notifications' && isOwner && (
                <form
                    onSubmit={e => {
                        e.preventDefault();
                        saveSection({ notifications }, 'Préférences de notifications enregistrées.');
                    }}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
                >
                    <div className="lg:col-span-7 cream-card p-5 space-y-4">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Alertes d'avis critiques &amp; Rapports
                        </h2>

                        <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-amber-50/50 border border-amber-200/70 cursor-pointer">
                            <div>
                                <p className="text-xs font-bold text-slate-900">Alerte instantanée sur avis négatif</p>
                                <p className="text-[11px] text-gray-500 mt-0.5">Recevez une alerte dès qu'un client laisse une note inférieure ou égale au seuil.</p>
                            </div>
                            <input
                                type="checkbox"
                                checked={Boolean(notifications.alert_negative_enabled)}
                                onChange={e => setNotifications({ ...notifications, alert_negative_enabled: e.target.checked })}
                                className="accent-amber-600 w-4 h-4 mt-0.5"
                            />
                        </label>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Seuil de déclenchement (étoiles)</label>
                                <select
                                    value={notifications.alert_threshold}
                                    onChange={e => setNotifications({ ...notifications, alert_threshold: Number(e.target.value) })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-semibold"
                                >
                                    <option value={1}>1 étoile uniquement</option>
                                    <option value={2}>2 étoiles et moins (Recommandé)</option>
                                    <option value={3}>3 étoiles et moins</option>
                                </select>
                            </div>

                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Rapport récapitulatif</label>
                                <select
                                    value={notifications.digest_frequency}
                                    onChange={e => setNotifications({ ...notifications, digest_frequency: e.target.value })}
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-semibold"
                                >
                                    <option value="daily">Quotidien (chaque matin)</option>
                                    <option value="weekly">Hebdomadaire (chaque lundi)</option>
                                    <option value="none">Désactivé</option>
                                </select>
                            </div>
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Emails destinataires des alertes</label>
                            <input
                                type="text"
                                value={notifications.alert_emails}
                                onChange={e => setNotifications({ ...notifications, alert_emails: e.target.value })}
                                placeholder="direction@etablissement.fr, manager@etablissement.fr"
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-amber-500"
                            />
                        </div>

                        <div className="pt-2 flex justify-end">
                            <button type="submit" disabled={busy} className="btn-gold-main px-5 py-2 rounded-full text-xs font-bold cursor-pointer">
                                Enregistrer les notifications
                            </button>
                        </div>
                    </div>

                    <div className="lg:col-span-5 cream-card p-5 space-y-4">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Canaux secondaires
                        </h2>

                        <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white border border-amber-200/70 cursor-pointer">
                            <div>
                                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><IconPhone className="w-3.5 h-3.5 text-amber-600" /> Alertes SMS / WhatsApp</p>
                                <p className="text-[11px] text-gray-500 mt-0.5">Notifier le responsable de garde sur son mobile.</p>
                            </div>
                            <input
                                type="checkbox"
                                checked={Boolean(notifications.sms_alerts_enabled)}
                                onChange={e => setNotifications({ ...notifications, sms_alerts_enabled: e.target.checked })}
                                className="accent-amber-600 w-4 h-4 mt-0.5"
                            />
                        </label>

                        {notifications.sms_alerts_enabled && (
                            <div>
                                <label className="block text-xs font-bold text-slate-800 mb-1">Numéro de mobile d'alerte</label>
                                <input
                                    type="text"
                                    value={notifications.sms_phone}
                                    onChange={e => setNotifications({ ...notifications, sms_phone: e.target.value })}
                                    placeholder="+33 6 12 34 56 78"
                                    className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs"
                                />
                            </div>
                        )}

                        <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white border border-amber-200/70 cursor-pointer">
                            <div>
                                <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5"><IconBell className="w-3.5 h-3.5 text-amber-600" /> Indicateur visuel en temps réel</p>
                                <p className="text-[11px] text-gray-500 mt-0.5">Afficher le compteur rouge sur le tableau de bord.</p>
                            </div>
                            <input
                                type="checkbox"
                                checked={Boolean(notifications.sound_enabled)}
                                onChange={e => setNotifications({ ...notifications, sound_enabled: e.target.checked })}
                                className="accent-amber-600 w-4 h-4 mt-0.5"
                            />
                        </label>
                    </div>
                </form>
            )}

            {/* 4. INTÉGRATIONS */}
            {activeTab === 'integrations' && isOwner && (
                <form
                    onSubmit={e => {
                        e.preventDefault();
                        saveSection({ integrations }, 'Intégrations mises à jour.');
                    }}
                    className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start"
                >
                    <div className="lg:col-span-6 cream-card p-5 space-y-4">
                        <div className="flex items-center justify-between border-b border-amber-900/10 pb-2">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900">Google Business Profile (Avis Google)</h2>
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${integrations.google_redirect_enabled ? 'badge-emerald' : 'badge-slate'}`}>
                                {integrations.google_redirect_enabled ? 'Actif' : 'Inactif'}
                            </span>
                        </div>

                        <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-amber-50/50 border border-amber-200/70 cursor-pointer">
                            <div>
                                <p className="text-xs font-bold text-slate-900">Rediriger les clients satisfaits vers Google</p>
                                <p className="text-[11px] text-gray-500 mt-0.5">Après soumission positive (sans alerte critique), invite le client à publier sur Google.</p>
                            </div>
                            <input
                                type="checkbox"
                                checked={Boolean(integrations.google_redirect_enabled)}
                                onChange={e => setIntegrations({ ...integrations, google_redirect_enabled: e.target.checked })}
                                className="accent-amber-600 w-4 h-4 mt-0.5"
                            />
                        </label>

                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Lien direct d'avis Google</label>
                            <input
                                type="url"
                                value={integrations.google_review_url}
                                onChange={e => setIntegrations({ ...integrations, google_review_url: e.target.value })}
                                placeholder="https://g.page/r/..."
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs focus:outline-none focus:border-amber-500"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Google Place ID (optionnel)</label>
                            <input
                                type="text"
                                value={integrations.google_place_id}
                                onChange={e => setIntegrations({ ...integrations, google_place_id: e.target.value })}
                                placeholder="ChIJ..."
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-mono"
                            />
                        </div>
                    </div>

                    <div className="lg:col-span-6 cream-card p-5 space-y-4">
                        <div className="flex items-center justify-between border-b border-amber-900/10 pb-2">
                            <h2 className="font-serif-title text-sm font-bold text-slate-900">Webhook &amp; API CRM / Zapier</h2>
                            <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${integrations.webhook_enabled ? 'badge-emerald' : 'badge-slate'}`}>
                                {integrations.webhook_enabled ? 'Connecté' : 'Désactivé'}
                            </span>
                        </div>

                        <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-white border border-amber-200/70 cursor-pointer">
                            <div>
                                <p className="text-xs font-bold text-slate-900">Activer l'envoi Webhook</p>
                                <p className="text-[11px] text-gray-500 mt-0.5">Envoie les nouvelles réponses vers Slack, Make, Zapier ou votre CRM.</p>
                            </div>
                            <input
                                type="checkbox"
                                checked={Boolean(integrations.webhook_enabled)}
                                onChange={e => setIntegrations({ ...integrations, webhook_enabled: e.target.checked })}
                                className="accent-amber-600 w-4 h-4 mt-0.5"
                            />
                        </label>

                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">URL du Webhook</label>
                            <input
                                type="url"
                                value={integrations.webhook_url}
                                onChange={e => setIntegrations({ ...integrations, webhook_url: e.target.value })}
                                placeholder="https://hooks.zapier.com/..."
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-mono"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Clé API établissement</label>
                            <div className="flex items-center gap-2">
                                <input
                                    type="text"
                                    readOnly
                                    value={integrations.api_key || 'Aucune clé générée'}
                                    className="flex-1 bg-slate-50 border border-amber-200 rounded-xl px-3.5 py-2 text-xs font-mono text-slate-700"
                                />
                                <button
                                    type="button"
                                    onClick={generateApiKey}
                                    className="btn-cream-outline px-3 py-2 rounded-xl text-xs font-bold cursor-pointer shrink-0"
                                >
                                    Générer
                                </button>
                                {integrations.api_key && (
                                    <button
                                        type="button"
                                        onClick={() => {
                                            navigator.clipboard?.writeText(integrations.api_key);
                                            onToast('Clé API copiée.');
                                        }}
                                        className="btn-cream-outline p-2 rounded-xl cursor-pointer"
                                        title="Copier"
                                    >
                                        <IconCopy className="w-4 h-4 text-amber-600" />
                                    </button>
                                )}
                            </div>
                        </div>

                        <div className="pt-1 flex justify-end">
                            <button type="submit" disabled={busy} className="btn-gold-main px-5 py-2 rounded-full text-xs font-bold cursor-pointer">
                                Enregistrer les intégrations
                            </button>
                        </div>
                    </div>
                </form>
            )}

            {/* 5. SÉCURITÉ */}
            {activeTab === 'security' && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <form onSubmit={updatePassword} className="lg:col-span-6 cream-card p-5 space-y-4">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Modifier mon mot de passe
                        </h2>

                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Mot de passe actuel *</label>
                            <input
                                type="password"
                                required
                                value={passwords.current_password}
                                onChange={e => setPasswords({ ...passwords, current_password: e.target.value })}
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Nouveau mot de passe (min. 8 caractères) *</label>
                            <input
                                type="password"
                                required
                                minLength={8}
                                value={passwords.password}
                                onChange={e => setPasswords({ ...passwords, password: e.target.value })}
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs"
                            />
                        </div>

                        <div>
                            <label className="block text-xs font-bold text-slate-800 mb-1">Confirmer le nouveau mot de passe *</label>
                            <input
                                type="password"
                                required
                                minLength={8}
                                value={passwords.password_confirmation}
                                onChange={e => setPasswords({ ...passwords, password_confirmation: e.target.value })}
                                className="w-full bg-white border border-amber-200 rounded-xl px-3.5 py-2 text-xs"
                            />
                        </div>

                        <div className="pt-1 flex justify-end">
                            <button type="submit" disabled={busy} className="btn-gold-main px-5 py-2 rounded-full text-xs font-bold cursor-pointer">
                                Mettre à jour le mot de passe
                            </button>
                        </div>
                    </form>

                    <div className="lg:col-span-6 cream-card p-5 space-y-4">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Sessions &amp; Protection d'accès
                        </h2>

                        {isOwner && (
                            <label className="flex items-start justify-between gap-3 p-3 rounded-xl bg-amber-50/50 border border-amber-200/70 cursor-pointer">
                                <div>
                                    <p className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                                        <IconShieldCheck className="w-4 h-4 text-amber-600" />
                                        Exiger la double vérification (2FA)
                                    </p>
                                    <p className="text-[11px] text-gray-500 mt-0.5">Renforce la protection lors des connexions depuis un nouvel appareil.</p>
                                </div>
                                <input
                                    type="checkbox"
                                    checked={Boolean(securityPrefs.two_factor_enabled)}
                                    onChange={e => {
                                        const next = { ...securityPrefs, two_factor_enabled: e.target.checked };
                                        setSecurityPrefs(next);
                                        saveSection({ security_prefs: next }, 'Politique de sécurité mise à jour.');
                                    }}
                                    className="accent-amber-600 w-4 h-4 mt-0.5"
                                />
                            </label>
                        )}

                        <div className="p-4 rounded-xl bg-white border border-amber-200/70 space-y-2 text-xs">
                            <p className="font-bold text-slate-900">Sessions actives</p>
                            <p className="text-[11px] text-gray-500">
                                Vous pouvez déconnecter tous les autres navigateurs ou tablettes connectés à votre compte en un clic.
                            </p>
                            <button
                                type="button"
                                disabled={busy}
                                onClick={revokeOtherSessions}
                                className="btn-cream-outline px-4 py-2 rounded-full text-xs font-bold cursor-pointer text-rose-700 border-rose-200 hover:bg-rose-50"
                            >
                                Déconnecter les autres sessions
                            </button>
                        </div>

                        {isOwner && (
                            <div className="p-4 rounded-xl bg-white border border-amber-200/70 space-y-2 text-xs">
                                <p className="font-bold text-slate-900">Journal d'audit récent ({auditLogs.length})</p>
                                {auditLogs.length === 0 ? (
                                    <p className="text-[11px] text-gray-400">Aucune action enregistrée récemment.</p>
                                ) : (
                                    <div className="space-y-1.5 max-h-44 overflow-y-auto pr-1">
                                        {auditLogs.slice(0, 12).map(log => (
                                            <div key={log.id} className="flex items-center justify-between text-[11px] py-1 border-b border-amber-100/80 last:border-0">
                                                <span className="font-semibold text-slate-800 truncate pr-2">
                                                    {log.actor_name || 'Système'} · <span className="font-mono text-amber-800">{log.action}</span>
                                                </span>
                                                <span className="text-gray-400 shrink-0">{String(log.created_at).slice(0, 16)}</span>
                                            </div>
                                        ))}
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            {/* 6. ABONNEMENT */}
            {activeTab === 'billing' && isOwner && (
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
                    <div className="lg:col-span-7 cream-card p-5 space-y-4">
                        <div className="flex items-center justify-between border-b border-amber-900/10 pb-3">
                            <div>
                                <span className="badge-gold px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider">Offre Active</span>
                                <h2 className="font-serif-title text-lg font-bold text-slate-900 mt-1">Satisfaction+ Business Pro</h2>
                            </div>
                            <span className="badge-emerald px-3 py-1 rounded-full text-xs font-bold">Actif</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                            <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/70">
                                <p className="text-gray-500">Réponses ce mois-ci</p>
                                <p className="font-serif-title text-2xl font-bold text-slate-900 mt-1">
                                    {usage.responses_this_month} <span className="text-xs font-sans text-gray-500 font-normal">/ Illimité</span>
                                </p>
                            </div>
                            <div className="p-3.5 rounded-xl bg-amber-50/50 border border-amber-200/70">
                                <p className="text-gray-500">Total cumulé</p>
                                <p className="font-serif-title text-2xl font-bold text-slate-900 mt-1">
                                    {usage.total_responses} <span className="text-xs font-sans text-gray-500 font-normal">avis</span>
                                </p>
                            </div>
                        </div>

                        <div className="space-y-2 text-xs pt-1">
                            <p className="font-bold text-slate-900">Inclus dans votre licence Devmeca :</p>
                            {[
                                'Questionnaires & réponses illimités',
                                'Personnalisation Marque Blanche complète & extraction de palette',
                                'Diffusion multi-canale (QR Code HD A5, Lien, WhatsApp, Kiosque)',
                                'Alertes avis critiques & Exports CSV illimités',
                            ].map(feat => (
                                <div key={feat} className="flex items-center gap-2 text-slate-700">
                                    <IconCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                                    <span>{feat}</span>
                                </div>
                            ))}
                        </div>
                    </div>

                    <div className="lg:col-span-5 cream-card p-5 space-y-4">
                        <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                            Facturation &amp; Support Devmeca
                        </h2>
                        <p className="text-xs text-gray-600 leading-relaxed">
                            Votre contrat est géré directement par votre conseiller <strong>Devmeca</strong>. Pour ajouter de nouveaux établissements ou modifier votre formule, contactez notre équipe dédiée.
                        </p>
                        <a
                            href="mailto:support@devmeca.com?subject=Abonnement%20Satisfaction%2B"
                            className="w-full btn-dark-gold py-2.5 rounded-full text-xs font-bold flex items-center justify-center gap-2"
                        >
                            <IconMail className="w-4 h-4 text-amber-400" />
                            <span>Contacter le support Devmeca</span>
                        </a>
                    </div>
                </div>
            )}

            {/* Devmeca Admin Panel */}
            {devmecaAdmin && (
                <div className="cream-card p-4 sm:p-5 space-y-3 border-amber-300">
                    <h2 className="font-serif-title text-sm font-bold text-slate-900 border-b border-amber-900/10 pb-2">
                        Administration Plateforme Devmeca ({tenants.length} établissements)
                    </h2>
                    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-2.5">
                        {tenants.map(t => (
                            <div key={t.id} className="flex items-center justify-between p-3 rounded-xl bg-white border border-amber-200/70 text-xs">
                                <span className="font-bold text-slate-900 truncate pr-2">{t.name}</span>
                                <button
                                    type="button"
                                    onClick={() => toggleTenant(t)}
                                    className={`px-3 py-1 rounded-full text-[11px] font-bold cursor-pointer shrink-0 ${
                                        t.active ? 'badge-emerald' : 'badge-rose'
                                    }`}
                                >
                                    {t.active ? 'Actif' : 'Suspendu'}
                                </button>
                            </div>
                        ))}
                    </div>
                </div>
            )}
        </div>
    );
}
