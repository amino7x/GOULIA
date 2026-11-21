import { useEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import './survey.css';

import demoQuestions from './demo-questions.json';

const survey = window.gouliaSurvey;
const published = survey?.endpoint ? survey : null;
const questions = survey?.questions ?? demoQuestions;

const I18N = {
    fr: {
        tagline: 'Votre avis, notre priorité',
        subtitleDefault: 'Votre avis nous aide à mieux vous servir',
        multipleHint: 'Sélectionnez une ou plusieurs réponses',
        scaleHint: '1 étant très insatisfait et 10 très satisfait',
        veryDissatisfied: 'Très insatisfait',
        verySatisfied: 'Très satisfait',
        commentPlaceholder: 'Laissez votre commentaire ici...',
        prev: 'Précédent',
        next: 'Suivant',
        finish: 'Terminer',
        sending: 'Envoi...',
        requiredError: 'Choisissez une réponse pour continuer.',
        contactTitle: 'Pour mieux vous',
        contactAccent: 'connaître',
        contactSubtitle: 'Veuillez nous laisser vos coordonnées pour que nous puissions prendre en compte votre avis.',
        lastName: 'Nom',
        firstName: 'Prénom',
        phone: 'Numéro de téléphone',
        email: 'Adresse email',
        lastNamePh: 'Entrez votre nom',
        firstNamePh: 'Entrez votre prénom',
        phonePh: 'Ex: 06 12 34 56 78',
        emailPh: 'exemple@email.com',
        reassurance: 'Vos informations sont en sécurité et seront utilisées uniquement pour améliorer notre service.',
        thankTitle: 'Merci',
        thankAccent: 'beaucoup !',
        thankBody: 'Votre avis compte énormément pour nous.',
        thankNotice: 'Vos réponses ont bien été enregistrées.',
        thankSoon: 'À très bientôt...',
        restart: 'Répondre à nouveau',
        starFeedback: [
            '1 étoile = Expérience décevante',
            '2 étoiles = Peut mieux faire',
            '3 étoiles = Expérience correcte',
            '4 étoiles = Très belle expérience',
            '5 étoiles = Une expérience parfaite !',
        ],
        emojiSub: ['Très déçu...', 'Pas top...', 'Ça va', 'Bien joué !', 'Super !'],
        yes: 'Oui',
        no: 'Non',
        chars: 'caractères',
        stepContact: 'Informations',
    },
    en: {
        tagline: 'Your feedback, our priority',
        subtitleDefault: 'Your opinion helps us serve you better',
        multipleHint: 'Select one or more answers',
        scaleHint: '1 being very dissatisfied and 10 very satisfied',
        veryDissatisfied: 'Very dissatisfied',
        verySatisfied: 'Very satisfied',
        commentPlaceholder: 'Leave your comment here...',
        prev: 'Previous',
        next: 'Next',
        finish: 'Finish',
        sending: 'Sending...',
        requiredError: 'Please select an answer to continue.',
        contactTitle: 'Tell us about',
        contactAccent: 'yourself',
        contactSubtitle: 'Leave your contact details so we can follow up on your feedback.',
        lastName: 'Last name',
        firstName: 'First name',
        phone: 'Phone number',
        email: 'Email address',
        lastNamePh: 'Enter your last name',
        firstNamePh: 'Enter your first name',
        phonePh: 'e.g. +33 6 12 34 56 78',
        emailPh: 'example@email.com',
        reassurance: 'Your information is safe and will only be used to improve our service.',
        thankTitle: 'Thank you',
        thankAccent: 'so much!',
        thankBody: 'Your feedback means a great deal to us.',
        thankNotice: 'Your responses have been recorded.',
        thankSoon: 'See you soon...',
        restart: 'Answer again',
        starFeedback: [
            '1 star = Disappointing experience',
            '2 stars = Room for improvement',
            '3 stars = Decent experience',
            '4 stars = Great experience',
            '5 stars = A perfect experience!',
        ],
        emojiSub: ['Very disappointed...', 'Not great...', 'Okay', 'Well done!', 'Awesome!'],
        yes: 'Yes',
        no: 'No',
        chars: 'characters',
        stepContact: 'Details',
    },
    ar: {
        tagline: 'رأيكم هو أولويتنا',
        subtitleDefault: 'رأيكم يساعدنا على خدمتكم بشكل أفضل',
        multipleHint: 'اختر إجابة واحدة أو أكثر',
        scaleHint: '1 غير راضٍ إطلاقاً و 10 راضٍ تماماً',
        veryDissatisfied: 'غير راضٍ إطلاقاً',
        verySatisfied: 'راضٍ تماماً',
        commentPlaceholder: 'اترك تعليقك هنا...',
        prev: 'السابق',
        next: 'التالي',
        finish: 'إنهاء',
        sending: 'جاري الإرسال...',
        requiredError: 'يرجى اختيار إجابة للمتابعة.',
        contactTitle: 'لنتعرف عليكم',
        contactAccent: 'أكثر',
        contactSubtitle: 'اتركوا لنا بياناتكم لنتمكن من أخذ رأيكم بعين الاعتبار.',
        lastName: 'الاسم العائلي',
        firstName: 'الاسم الشخصي',
        phone: 'رقم الهاتف',
        email: 'البريد الإلكتروني',
        lastNamePh: 'أدخل اسمك العائلي',
        firstNamePh: 'أدخل اسمك الشخصي',
        phonePh: 'مثال: 06 12 34 56 78',
        emailPh: 'example@email.com',
        reassurance: 'معلوماتكم محمية ولن تُستخدم إلا لتحسين جودة خدماتنا.',
        thankTitle: 'شكراً',
        thankAccent: 'جزيلاً لكم!',
        thankBody: 'رأيكم يهمنا كثيراً.',
        thankNotice: 'تم تسجيل إجاباتكم بنجاح.',
        thankSoon: 'إلى اللقاء قريباً...',
        restart: 'الإجابة مرة أخرى',
        starFeedback: [
            'نجمة واحدة = تجربة مخيبة',
            'نجمتان = يمكن التحسين',
            '3 نجوم = تجربة مقبولة',
            '4 نجوم = تجربة جيدة جداً',
            '5 نجوم = تجربة مثالية!',
        ],
        emojiSub: ['مخيب جداً...', 'ليس جيداً...', 'مقبول', 'جيد جداً!', 'ممتاز!'],
        yes: 'نعم',
        no: 'لا',
        chars: 'حرف',
        stepContact: 'المعلومات',
    },
};

const LANGS = [
    { code: 'fr', flag: '🇫🇷', label: 'Français' },
    { code: 'en', flag: '🇬🇧', label: 'English' },
    { code: 'ar', flag: '🇲🇦', label: 'العربية' },
];

function parseHex(hex, fallback = '#d4af37') {
    const clean = /^#[0-9a-fA-F]{6}$/.test(hex ?? '') ? hex : fallback;
    return [
        parseInt(clean.slice(1, 3), 16),
        parseInt(clean.slice(3, 5), 16),
        parseInt(clean.slice(5, 7), 16),
    ];
}

function hexToRgba(hex, alpha, fallback = '#d4af37') {
    const [r, g, b] = parseHex(hex, fallback);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function mixHex(hexA, hexB, weightB) {
    const [r1, g1, b1] = parseHex(hexA, '#ffffff');
    const [r2, g2, b2] = parseHex(hexB, '#0f172a');
    const r = Math.round(r1 * (1 - weightB) + r2 * weightB);
    const g = Math.round(g1 * (1 - weightB) + g2 * weightB);
    const b = Math.round(b1 * (1 - weightB) + b2 * weightB);
    return `rgb(${r}, ${g}, ${b})`;
}

function formatClock(timezone) {
    try {
        const now = new Date();
        const datePart = new Intl.DateTimeFormat('fr-FR', {
            timeZone: timezone || undefined,
            day: '2-digit',
            month: '2-digit',
            year: 'numeric',
        }).format(now);
        const timePart = new Intl.DateTimeFormat('fr-FR', {
            timeZone: timezone || undefined,
            hour: '2-digit',
            minute: '2-digit',
            hour12: false,
        }).format(now);
        return `${datePart} - ${timePart}`;
    } catch {
        const now = new Date();
        return now.toLocaleDateString('fr-FR') + ' - ' + now.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' });
    }
}

function QuestionRenderer({ question, answer, comment, onChange, onCommentChange, t }) {
    const [hoverStar, setHoverStar] = useState(0);

    if (question.type === 'text') {
        const max = question.maxLength ?? 500;
        return (
            <div className="relative max-w-2xl mx-auto">
                <span className="absolute left-4 top-4 text-amber-600/70 dark:text-amber-400/70 pointer-events-none" aria-hidden="true">✎</span>
                <textarea
                    aria-labelledby="question-heading"
                    rows={4}
                    maxLength={max}
                    value={answer ?? ''}
                    onChange={e => onChange(e.target.value)}
                    placeholder={t.commentPlaceholder}
                    className="custom-textarea w-full rounded-2xl pl-11 pr-4 py-3.5 text-sm leading-relaxed italic resize-none"
                />
                <div className="text-right text-[11px] font-semibold text-gray-500 dark:text-gray-400 mt-1.5">
                    {(answer ?? '').length} / {max} {t.chars}
                </div>
            </div>
        );
    }

    // 1. Stars (1-5)
    if (question.stars || question.editorType === 'stars') {
        const current = Number(answer) || 0;
        const active = hoverStar || current;
        return (
            <div className="space-y-6">
                <div className="flex items-center justify-center gap-3 sm:gap-5" role="radiogroup" aria-labelledby="question-heading">
                    {[1, 2, 3, 4, 5].map(val => (
                        <button
                            key={val}
                            type="button"
                            role="radio"
                            aria-checked={current === val}
                            aria-label={`${val} / 5`}
                            onMouseEnter={() => setHoverStar(val)}
                            onMouseLeave={() => setHoverStar(0)}
                            onClick={() => onChange(val)}
                            className={`text-4xl sm:text-5xl transition-transform duration-200 cursor-pointer ${
                                val <= active ? 'text-amber-400 scale-110 drop-shadow-[0_4px_12px_rgba(212,175,55,0.45)]' : 'text-gray-300 dark:text-gray-600 hover:scale-105'
                            }`}
                        >
                            ★
                        </button>
                    ))}
                </div>
                {active > 0 && (
                    <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-amber-100/80 dark:bg-amber-900/40 border border-amber-300/60 text-xs font-semibold text-amber-900 dark:text-amber-200">
                        <span>✨</span>
                        <span>{t.starFeedback[active - 1]}</span>
                    </div>
                )}
                {question.allow_comment && (
                    <OptionalComment value={comment} onChange={onCommentChange} placeholder={t.commentPlaceholder} />
                )}
            </div>
        );
    }

    // 2. Emoji (5 items)
    if (question.icons) {
        return (
            <div className="space-y-8">
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 sm:gap-4" role="radiogroup" aria-labelledby="question-heading">
                    {question.choices.map((label, index) => {
                        const value = question.values?.[index] ?? label;
                        const selected = answer === value;
                        return (
                            <button
                                key={label}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => onChange(value)}
                                className={`emoji-card flex flex-col items-center justify-center p-3 rounded-2xl bg-white/60 dark:bg-slate-800/50 border border-amber-900/10 dark:border-white/10 cursor-pointer ${
                                    selected ? 'selected bg-white dark:bg-slate-800' : ''
                                }`}
                            >
                                <div className="emoji-icon-wrapper w-14 h-14 sm:w-16 sm:h-16 rounded-full bg-linear-to-b from-amber-100 to-amber-200 dark:from-amber-950/60 dark:to-amber-900/30 flex items-center justify-center text-3xl sm:text-4xl mb-2.5 shadow-md border-2 border-amber-300/40">
                                    {question.icons[index]}
                                </div>
                                <span className="text-xs sm:text-sm font-bold text-slate-900 dark:text-gray-100">{label}</span>
                                <span className="text-[10px] text-gray-500 dark:text-gray-400">{t.emojiSub[index] ?? ''}</span>
                            </button>
                        );
                    })}
                </div>
                {question.allow_comment && (
                    <OptionalComment value={comment} onChange={onCommentChange} placeholder={t.commentPlaceholder} />
                )}
            </div>
        );
    }

    // 3. Oui / Non
    if (question.values?.[0] === 'yes' && question.values?.[1] === 'no') {
        return (
            <div className="space-y-8">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6 max-w-xl mx-auto pt-2" role="radiogroup" aria-labelledby="question-heading">
                    {question.choices.map((label, index) => {
                        const value = question.values[index];
                        const selected = answer === value;
                        const displayLabel = value === 'yes' ? t.yes : value === 'no' ? t.no : label;
                        return (
                            <button
                                key={value}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => onChange(value)}
                                className={`option-pill-btn rounded-full py-5 px-8 flex items-center justify-center gap-3 cursor-pointer ${
                                    selected ? (value === 'yes' ? 'selected-yes' : 'selected-no') : ''
                                }`}
                            >
                                <span className="text-2xl" aria-hidden="true">{value === 'yes' ? '👍' : '👎'}</span>
                                <span className="serif-title text-xl font-bold">{displayLabel}</span>
                            </button>
                        );
                    })}
                </div>
                {question.allow_comment && (
                    <OptionalComment value={comment} onChange={onCommentChange} placeholder={t.commentPlaceholder} />
                )}
            </div>
        );
    }

    // 4. Échelle 1 à 10
    if (question.type === 'single' && question.choices?.length === 10 && question.choices[0] === 1) {
        return (
            <div className="space-y-6 max-w-3xl mx-auto px-1">
                <div className="flex items-center justify-center sm:justify-between flex-wrap gap-2 sm:gap-2.5" role="radiogroup" aria-labelledby="question-heading">
                    {question.choices.map(score => {
                        const selected = answer === score;
                        return (
                            <button
                                key={score}
                                type="button"
                                role="radio"
                                aria-checked={selected}
                                onClick={() => onChange(score)}
                                className={`scale-circle-btn flex items-center justify-center cursor-pointer ${selected ? 'selected-scale' : ''}`}
                            >
                                {score}
                            </button>
                        );
                    })}
                </div>
                <div className="space-y-2">
                    <div className="scale-line-track w-full rounded-full" />
                    <div className="flex items-center justify-between text-xs font-semibold text-gray-600 dark:text-gray-300">
                        <span className="flex items-center gap-1.5">🙁 {t.veryDissatisfied}</span>
                        <span className="flex items-center gap-1.5">{t.verySatisfied} 😊</span>
                    </div>
                </div>
                {question.allow_comment && (
                    <OptionalComment value={comment} onChange={onCommentChange} placeholder={t.commentPlaceholder} />
                )}
            </div>
        );
    }

    // 5. Choix multiple (or generic single)
    const multiple = question.type === 'multiple';
    const selectedList = multiple ? (answer ?? []) : [];
    const choiceIcons = ['🎧', '⚡', '😊', '⭐', '✨', '💎'];

    return (
        <div className="space-y-8">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-left max-w-3xl mx-auto" role="group" aria-labelledby="question-heading">
                {question.choices.map((label, index) => {
                    const value = question.values?.[index] ?? label;
                    const checked = multiple ? selectedList.includes(value) : answer === value;
                    return (
                        <button
                            key={label}
                            type="button"
                            onClick={() => onChange(
                                multiple
                                    ? (checked ? selectedList.filter(item => item !== value) : [...selectedList, value])
                                    : value
                            )}
                            className={`option-pill-btn rounded-2xl p-4 sm:p-5 flex items-center gap-4 cursor-pointer text-left ${checked ? 'selected-option' : ''}`}
                        >
                            <span className={`w-6 h-6 rounded-md border-2 flex items-center justify-center shrink-0 text-xs font-bold transition-colors ${
                                checked
                                    ? 'bg-amber-500 border-amber-500 text-white'
                                    : 'border-amber-500/50 bg-white dark:bg-slate-900 text-transparent'
                            }`}>
                                ✓
                            </span>
                            <span className="w-9 h-9 rounded-full bg-black/5 dark:bg-white/10 flex items-center justify-center text-base shrink-0" aria-hidden="true">
                                {choiceIcons[index % choiceIcons.length]}
                            </span>
                            <span className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">{label}</span>
                        </button>
                    );
                })}
            </div>
            {question.allow_comment && (
                <OptionalComment value={comment} onChange={onCommentChange} placeholder={t.commentPlaceholder} />
            )}
        </div>
    );
}

function OptionalComment({ value, onChange, placeholder }) {
    return (
        <div className="relative max-w-2xl mx-auto mt-6">
            <span className="absolute left-4 top-3.5 text-gray-400 text-sm pointer-events-none" aria-hidden="true">✎</span>
            <textarea
                rows={2}
                maxLength={500}
                value={value ?? ''}
                onChange={e => onChange(e.target.value)}
                placeholder={placeholder}
                className="custom-textarea w-full rounded-2xl pl-10 pr-16 py-3 text-xs sm:text-sm resize-none italic"
            />
            <span className="absolute right-4 bottom-2.5 text-[10px] font-semibold text-gray-400">
                {(value ?? '').length} / 500
            </span>
        </div>
    );
}

function Survey() {
    const settings = survey?.settings ?? {};
    const collectContact = Boolean(settings.collect_contact);
    const urlParams = useMemo(() => new URLSearchParams(window.location.search), []);
    const sourceCode = survey?.source ?? urlParams.get('src') ?? null;
    const isKiosk = Boolean(survey?.kiosk || urlParams.get('kiosk') === '1');

    const [step, setStep] = useState(0);
    const [answers, setAnswers] = useState({});
    const [comments, setComments] = useState({});
    const [contact, setContact] = useState({ first_name: '', last_name: '', phone: '', email: '' });
    const [error, setError] = useState('');
    const [dark, setDark] = useState(settings.theme === 'dark');
    const [lang, setLang] = useState(() => {
        const nav = (navigator.language || 'fr').slice(0, 2).toLowerCase();
        return ['fr', 'en', 'ar'].includes(nav) ? nav : 'fr';
    });
    const [langOpen, setLangOpen] = useState(false);
    const [clock, setClock] = useState(() => formatClock(settings.timezone));
    const [sending, setSending] = useState(false);
    const [submitOutcome, setSubmitOutcome] = useState(null);
    const [kioskCountdown, setKioskCountdown] = useState(null);

    const visibleQuestions = useMemo(() => {
        return questions
            .filter(q => {
                if (!q.condition?.question_id) return true;
                const refVal = answers[q.condition.question_id];
                if (refVal === undefined || refVal === null || refVal === '') return false;
                const target = q.condition.value;
                if (q.condition.operator === 'lte') return Number(refVal) <= Number(target);
                if (q.condition.operator === 'gte') return Number(refVal) >= Number(target);
                return String(refVal) === String(target);
            })
            .map(q => {
                const tr = q.translations?.[lang];
                if (!tr) return q;
                return { ...q, title: tr.title || q.title, description: tr.description || q.description };
            });
    }, [answers, lang]);

    const totalSteps = visibleQuestions.length + (collectContact ? 1 : 0);

    const inFlight = useRef(false);
    const submissionKey = useRef(null);
    const headingRef = useRef(null);
    const navigated = useRef(false);

    const t = I18N[lang];
    const isContactStep = collectContact && step === visibleQuestions.length;
    const isThankYou = step >= totalSteps;
    const question = step < visibleQuestions.length ? visibleQuestions[step] : null;

    useEffect(() => {
        document.documentElement.classList.toggle('dark', dark);
    }, [dark]);

    useEffect(() => {
        const root = document.documentElement;
        const primary = /^#[0-9a-fA-F]{6}$/.test(settings.primary ?? '') ? settings.primary : '#d4af37';
        const secondary = /^#[0-9a-fA-F]{6}$/.test(settings.secondary ?? '') ? settings.secondary : '#0f172a';

        root.style.setProperty('--color-primary', primary);
        root.style.setProperty('--color-secondary', secondary);
        root.style.setProperty('--accent-glow', hexToRgba(primary, 0.35));
        root.style.setProperty('--primary-12', hexToRgba(primary, 0.12));
        root.style.setProperty('--primary-20', hexToRgba(primary, 0.20));
        root.style.setProperty('--primary-40', hexToRgba(primary, 0.42));
        root.style.setProperty('--primary-55', hexToRgba(primary, 0.55));

        root.style.setProperty('--secondary-dark', mixHex(secondary, '#020617', 0.35));
        root.style.setProperty('--secondary-deep', mixHex(secondary, '#020617', 0.72));

        root.style.setProperty('--bg-light-start', mixHex('#ffffff', secondary, 0.06));
        root.style.setProperty('--bg-light-mid', mixHex('#ffffff', primary, 0.11));
        root.style.setProperty('--bg-light-end', mixHex('#ffffff', secondary, 0.12));

        root.style.setProperty(
            '--glass-light-bg',
            `linear-gradient(145deg, rgba(255, 255, 255, 0.96), ${hexToRgba(primary, 0.08)})`,
        );
        root.style.setProperty(
            '--glass-dark-bg',
            `linear-gradient(145deg, ${hexToRgba(secondary, 0.94, '#0f172a')}, rgba(15, 23, 42, 0.95))`,
        );
    }, [settings.primary, settings.secondary]);

    useEffect(() => {
        const timer = setInterval(() => setClock(formatClock(settings.timezone)), 15000);
        return () => clearInterval(timer);
    }, [settings.timezone]);

    useEffect(() => {
        if (navigated.current) headingRef.current?.focus();
    }, [step]);

    function navigate(next) {
        navigated.current = true;
        setError('');
        setStep(next);
    }

    async function handleSubmit(e) {
        e.preventDefault();
        if (inFlight.current) return;

        if (question) {
            const answer = answers[question.id];
            if (!question.optional && (answer === undefined || answer === '' || (Array.isArray(answer) && answer.length === 0))) {
                setError(t.requiredError);
                return;
            }
        }

        if (step < totalSteps - 1) {
            navigate(step + 1);
            return;
        }

        if (!published) {
            navigate(totalSteps);
            return;
        }

        inFlight.current = true;
        setSending(true);
        setError('');

        try {
            submissionKey.current ??= crypto.randomUUID();
            const payload = {
                version: published.version,
                key: submissionKey.current,
                answers,
                comments,
                source: sourceCode,
                locale: lang,
                consent_given: collectContact,
                ...(collectContact ? { contact } : {}),
            };
            const response = await fetch(published.endpoint, {
                method: 'POST',
                headers: {
                    Accept: 'application/json',
                    'Content-Type': 'application/json',
                    'X-CSRF-TOKEN': document.querySelector('meta[name="csrf-token"]').content,
                },
                body: JSON.stringify(payload),
            });

            if (response.status === 422) {
                const { errors } = await response.json();
                const invalid = visibleQuestions.findIndex(item => errors?.['answers.' + item.id]);
                if (invalid >= 0) navigate(invalid);
                setError(Object.values(errors ?? {})[0]?.[0] ?? t.requiredError);
                return;
            }
            if (response.status === 409) {
                const detail = await response.json().catch(() => ({}));
                setError(detail.message ?? 'Ce questionnaire a changé. Rechargez la page.');
                return;
            }
            if (!response.ok) {
                setError('Envoi impossible. Réessayez.');
                return;
            }
            const result = await response.json().catch(() => ({}));
            setSubmitOutcome(result);
            navigate(totalSteps);
        } catch {
            setError('Envoi impossible. Vérifiez votre connexion.');
        } finally {
            inFlight.current = false;
            setSending(false);
        }
    }

    useEffect(() => {
        if (!isThankYou || !isKiosk) return;
        setKioskCountdown(4);
        const interval = setInterval(() => {
            setKioskCountdown(prev => {
                if (prev === null) return null;
                if (prev <= 1) {
                    clearInterval(interval);
                    resetDemo();
                    return null;
                }
                return prev - 1;
            });
        }, 1000);
        return () => clearInterval(interval);
    }, [isThankYou, isKiosk]);

    function resetDemo() {
        submissionKey.current = null;
        setSubmitOutcome(null);
        setKioskCountdown(null);
        setAnswers({});
        setComments({});
        setContact({ first_name: '', last_name: '', phone: '', email: '' });
        navigate(0);
    }

    const activeLangObj = useMemo(() => LANGS.find(l => l.code === lang) ?? LANGS[0], [lang]);

    return (
        <div
            dir={lang === 'ar' ? 'rtl' : 'ltr'}
            className="luxe-bg-pattern flex items-center justify-center min-h-screen p-4 sm:p-6 lg:p-10"
        >
            <div className="w-full max-w-5xl relative">
                <div className="glass-frame p-6 sm:p-10 relative">
                    {/* TOP BAR HEADER */}
                    <header className="flex flex-col md:flex-row items-center justify-between gap-4 pb-6 border-b border-black/10 dark:border-white/10">
                        <div className="flex items-center gap-2.5 text-slate-800 dark:text-slate-200 font-semibold text-xs sm:text-sm">
                            <span
                                className="w-1.5 h-6 rounded-full inline-block"
                                style={{ background: 'linear-gradient(180deg, var(--color-primary), var(--color-secondary))' }}
                            />
                            <span>{settings.tagline || t.tagline}</span>
                            <span style={{ color: 'var(--color-primary)' }}>♡</span>
                        </div>

                        <div className="flex items-center justify-center">
                            {settings.logo_url ? (
                                <img
                                    src={settings.logo_url}
                                    alt={survey?.establishment ?? 'Logo'}
                                    className="h-12 max-w-50 object-contain"
                                />
                            ) : (
                                <div className="px-5 py-2 rounded-2xl border border-amber-400/40 bg-amber-500/5 text-center">
                                    <span className="serif-title text-base sm:text-lg font-bold text-slate-900 dark:text-amber-300">
                                        {survey?.establishment ?? 'GOULIA'}
                                    </span>
                                </div>
                            )}
                        </div>

                        <div className="flex items-center gap-2.5 text-xs">
                            <div className="flex items-center gap-1.5 text-gray-700 dark:text-gray-300 font-semibold bg-black/5 dark:bg-white/5 px-3 py-2 rounded-xl">
                                <span aria-hidden="true">🕒</span>
                                <span>{clock}</span>
                            </div>

                            <div className="relative">
                                <button
                                    type="button"
                                    onClick={() => setLangOpen(v => !v)}
                                    className="flex items-center gap-1.5 bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-gray-800 dark:text-gray-200 px-3 py-2 rounded-xl font-semibold cursor-pointer"
                                >
                                    <span>{activeLangObj.flag}</span>
                                    <span>{activeLangObj.label}</span>
                                    <span className="text-[10px] opacity-60">▾</span>
                                </button>
                                {langOpen && (
                                    <div className="absolute right-0 mt-2 w-36 bg-white dark:bg-slate-900 border border-amber-400/30 rounded-2xl shadow-xl py-1.5 z-50 text-xs font-semibold">
                                        {LANGS.map(item => (
                                            <button
                                                key={item.code}
                                                type="button"
                                                onClick={() => { setLang(item.code); setLangOpen(false); }}
                                                className="w-full flex items-center justify-between px-4 py-2 hover:bg-amber-500/10 text-gray-800 dark:text-gray-200 cursor-pointer"
                                            >
                                                <span>{item.flag} {item.label}</span>
                                                {lang === item.code && <span className="text-amber-500">✓</span>}
                                            </button>
                                        ))}
                                    </div>
                                )}
                            </div>

                            <button
                                type="button"
                                onClick={() => setDark(d => !d)}
                                aria-label="Changer le thème"
                                className="w-9 h-9 rounded-xl bg-black/5 dark:bg-white/5 hover:bg-black/10 dark:hover:bg-white/10 text-amber-600 dark:text-amber-400 flex items-center justify-center cursor-pointer"
                            >
                                {dark ? '☀️' : '🌙'}
                            </button>
                        </div>
                    </header>

                    {/* STEPPER */}
                    {!isThankYou && (
                        <div className="py-5 border-b border-black/5 dark:border-white/5">
                            <div className="flex items-center justify-center gap-1.5 sm:gap-3 max-w-2xl mx-auto">
                                {Array.from({ length: totalSteps }).map((_, idx) => {
                                    const done = idx < step;
                                    const current = idx === step;
                                    return (
                                        <div key={idx} className="flex items-center">
                                            <div
                                                className={`w-7 h-7 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-xs font-bold transition-all ${
                                                    done || current
                                                        ? 'text-white shadow-md'
                                                        : 'bg-gray-200 dark:bg-gray-800 text-gray-500'
                                                }`}
                                                style={
                                                    done
                                                        ? { backgroundColor: 'var(--color-primary)' }
                                                        : current
                                                        ? { backgroundColor: 'var(--color-secondary)', border: '2px solid var(--color-primary)' }
                                                        : undefined
                                                }
                                            >
                                                {done ? '✓' : idx + 1}
                                            </div>
                                            {idx < totalSteps - 1 && (
                                                <div
                                                    className={`w-6 sm:w-12 h-0.5 mx-1 rounded ${done ? '' : 'bg-gray-300 dark:bg-gray-700'}`}
                                                    style={done ? { backgroundColor: 'var(--color-primary)' } : undefined}
                                                />
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        </div>
                    )}

                    {/* THANK YOU SCREEN */}
                    {isThankYou ? (
                        <main className="py-12 text-center max-w-xl mx-auto space-y-6">
                            <div className="w-20 h-20 rounded-full bg-linear-to-tr from-amber-400 to-amber-600 flex items-center justify-center text-white text-3xl mx-auto shadow-xl shadow-amber-500/30">
                                ✓
                            </div>
                            <h1 ref={headingRef} tabIndex={-1} className="serif-title text-3xl sm:text-5xl font-extrabold text-slate-900 dark:text-white">
                                {t.thankTitle} <span className="serif-italic text-amber-600 dark:text-amber-400 font-normal">{t.thankAccent}</span>
                            </h1>
                            <p className="text-sm sm:text-base text-gray-600 dark:text-gray-300">{t.thankBody}</p>
                            <div className="inline-flex items-center gap-3 px-6 py-3.5 rounded-2xl bg-amber-500/10 border border-amber-400/30 text-xs sm:text-sm font-medium text-amber-900 dark:text-amber-200">
                                <span>📩</span>
                                <span>{t.thankNotice}</span>
                            </div>

                            {submitOutcome?.reward && (
                                <div className="p-5 rounded-3xl bg-linear-to-br from-amber-50 to-amber-100/70 dark:from-amber-900/30 dark:to-slate-900 border-2 border-amber-400/80 shadow-lg space-y-2 text-center">
                                    <p className="text-[11px] uppercase tracking-widest font-bold text-amber-700 dark:text-amber-300">Votre cadeau de remerciement</p>
                                    <h2 className="serif-title text-xl font-bold text-slate-900 dark:text-white">{submitOutcome.reward.title}</h2>
                                    {submitOutcome.reward.description && (
                                        <p className="text-xs text-slate-600 dark:text-slate-300">{submitOutcome.reward.description}</p>
                                    )}
                                    <div className="inline-block px-5 py-2 rounded-xl bg-slate-900 text-amber-300 font-mono text-lg font-extrabold tracking-widest mt-1">
                                        {submitOutcome.reward.code}
                                    </div>
                                    <p className="text-[11px] text-gray-500 dark:text-gray-400">
                                        Présentez ce code en caisse · Valable jusqu'au {submitOutcome.reward.expires_at}
                                    </p>
                                </div>
                            )}

                            {submitOutcome?.google_review_url && (
                                <div className="p-5 rounded-3xl bg-white/80 dark:bg-slate-900/80 border border-amber-300/60 shadow-md space-y-3">
                                    <p className="text-sm font-bold text-slate-900 dark:text-white">
                                        Votre expérience vous a plu ? Partagez-la sur Google !
                                    </p>
                                    <a
                                        href={submitOutcome.google_review_url}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="btn-dynamic inline-flex items-center justify-center gap-2 px-6 py-3 rounded-full text-xs sm:text-sm font-bold text-white shadow-md"
                                    >
                                        <span>★ Laisser un avis sur Google</span>
                                        <span>↗</span>
                                    </a>
                                </div>
                            )}

                            {kioskCountdown !== null && (
                                <p className="text-xs font-semibold text-amber-700 dark:text-amber-300">
                                    Mode Kiosque : retour à l'accueil dans {kioskCountdown}s...
                                </p>
                            )}
                            <p className="serif-italic text-xl text-slate-800 dark:text-amber-300 pt-2">
                                {t.thankSoon} <span className="text-amber-500">♡</span>
                            </p>
                            {!published && (
                                <div className="pt-4">
                                    <button type="button" onClick={resetDemo} className="btn-prev px-6 py-2.5 rounded-full text-xs font-bold cursor-pointer">
                                        {t.restart}
                                    </button>
                                </div>
                            )}
                        </main>
                    ) : isContactStep ? (
                        /* CONTACT STEP */
                        <form onSubmit={handleSubmit} className="py-6 sm:py-10 max-w-3xl mx-auto space-y-6">
                            <div className="text-center mb-6">
                                <h1 ref={headingRef} tabIndex={-1} className="text-3xl sm:text-4xl font-extrabold text-slate-900 dark:text-white mb-2">
                                    {t.contactTitle} <span className="serif-italic text-amber-600 dark:text-amber-400 font-normal">{t.contactAccent}</span>
                                </h1>
                                <p className="text-xs sm:text-sm text-gray-600 dark:text-gray-400">{t.contactSubtitle}</p>
                            </div>

                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-6">
                                <div>
                                    <label className="block text-xs font-bold text-slate-900 dark:text-gray-200 mb-1.5 ml-2">{t.lastName}</label>
                                    <div className="input-pill-container">
                                        <span className="w-10 h-10 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center shrink-0 text-sm">👤</span>
                                        <input
                                            type="text"
                                            value={contact.last_name}
                                            onChange={e => setContact({ ...contact, last_name: e.target.value })}
                                            placeholder={t.lastNamePh}
                                            className="w-full bg-transparent border-0 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-900 dark:text-gray-200 mb-1.5 ml-2">{t.firstName}</label>
                                    <div className="input-pill-container">
                                        <span className="w-10 h-10 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center shrink-0 text-sm">👤</span>
                                        <input
                                            type="text"
                                            value={contact.first_name}
                                            onChange={e => setContact({ ...contact, first_name: e.target.value })}
                                            placeholder={t.firstNamePh}
                                            className="w-full bg-transparent border-0 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-900 dark:text-gray-200 mb-1.5 ml-2">{t.phone}</label>
                                    <div className="input-pill-container">
                                        <span className="w-10 h-10 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center shrink-0 text-sm">📞</span>
                                        <input
                                            type="tel"
                                            value={contact.phone}
                                            onChange={e => setContact({ ...contact, phone: e.target.value })}
                                            placeholder={t.phonePh}
                                            className="w-full bg-transparent border-0 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none"
                                        />
                                    </div>
                                </div>
                                <div>
                                    <label className="block text-xs font-bold text-slate-900 dark:text-gray-200 mb-1.5 ml-2">{t.email}</label>
                                    <div className="input-pill-container">
                                        <span className="w-10 h-10 rounded-full bg-slate-900 text-amber-400 flex items-center justify-center shrink-0 text-sm">✉️</span>
                                        <input
                                            type="email"
                                            value={contact.email}
                                            onChange={e => setContact({ ...contact, email: e.target.value })}
                                            placeholder={t.emailPh}
                                            className="w-full bg-transparent border-0 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none"
                                        />
                                    </div>
                                </div>
                            </div>

                            <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-400/30 flex items-center gap-3 text-xs text-amber-900 dark:text-amber-200">
                                <span className="text-lg">🛡️</span>
                                <p className="font-medium">{t.reassurance}</p>
                            </div>

                            {error && <p role="alert" className="text-center text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>}

                            <div className="flex items-center justify-between pt-4">
                                <button type="button" onClick={() => navigate(step - 1)} className="btn-prev px-6 sm:px-8 py-3 rounded-full text-xs sm:text-sm font-bold cursor-pointer">
                                    ‹ {t.prev}
                                </button>
                                <button type="submit" disabled={sending} className="btn-dynamic px-8 sm:px-10 py-3.5 rounded-full text-xs sm:text-sm font-bold text-white cursor-pointer">
                                    {sending ? t.sending : `✓ ${t.finish} ›`}
                                </button>
                            </div>
                        </form>
                    ) : (
                        /* QUESTION STEP */
                        <form onSubmit={handleSubmit} className="py-8 sm:py-10 text-center max-w-4xl mx-auto">
                            <div className="flex items-center justify-center gap-4 mb-2">
                                <span className="hidden sm:inline-block w-16 h-[1.5px] bg-linear-to-r from-transparent via-amber-400 to-transparent" />
                                <h1
                                    id="question-heading"
                                    ref={headingRef}
                                    tabIndex={-1}
                                    className="serif-title text-2xl sm:text-4xl font-extrabold text-slate-900 dark:text-white tracking-tight"
                                >
                                    {question.title}
                                </h1>
                                <span className="hidden sm:inline-block w-16 h-[1.5px] bg-linear-to-r from-transparent via-amber-400 to-transparent" />
                            </div>

                            <p className="text-xs sm:text-sm font-medium text-gray-500 dark:text-gray-400 mb-8">
                                {question.description || question.hint || (question.type === 'multiple' ? t.multipleHint : t.subtitleDefault)}
                            </p>

                            <QuestionRenderer
                                question={question}
                                answer={answers[question.id]}
                                comment={comments[question.id]}
                                onChange={val => {
                                    setError('');
                                    setAnswers(prev => ({ ...prev, [question.id]: val }));
                                }}
                                onCommentChange={val => setComments(prev => ({ ...prev, [question.id]: val }))}
                                t={t}
                            />

                            {error && <p role="alert" className="mt-6 text-xs font-bold text-rose-600 dark:text-rose-400">{error}</p>}

                            <div className={`flex items-center ${step > 0 ? 'justify-between' : 'justify-end'} pt-8 mt-8 border-t border-amber-900/5 dark:border-white/5 max-w-3xl mx-auto`}>
                                {step > 0 && (
                                    <button type="button" onClick={() => navigate(step - 1)} className="btn-prev px-6 sm:px-8 py-3 rounded-full text-xs sm:text-sm font-bold cursor-pointer">
                                        ‹ {t.prev}
                                    </button>
                                )}
                                <button type="submit" disabled={sending} className="btn-dynamic px-8 sm:px-10 py-3.5 rounded-full text-xs sm:text-sm font-bold text-white cursor-pointer">
                                    {sending ? t.sending : (step === totalSteps - 1 ? `${t.finish} ›` : `${t.next} ›`)}
                                </button>
                            </div>
                        </form>
                    )}
                </div>
            </div>
        </div>
    );
}

createRoot(document.getElementById('app')).render(<Survey />);
