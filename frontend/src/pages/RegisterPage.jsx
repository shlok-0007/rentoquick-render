import { returnPath } from '../lib/returnPath';
import { useState, useEffect, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { GoogleLogin } from '@react-oauth/google';
import toast from 'react-hot-toast';
import { Eye, EyeOff, Zap, ArrowRight, CheckCircle, Ticket, Loader2 } from 'lucide-react';
import { z } from 'zod';

const registerSchema = t => z.object({
    name: z.string().min(2, t('accountRecovery.nameTooShort')),
    email: z.string().email(t('accountRecovery.invalidEmail')),
    password: z.string().min(6, t('accountRecovery.short')),
    confirmPassword: z.string(),
    phone: z.string().regex(/^[6-9]\d{9}$/, t('accountRecovery.invalidPhone')).optional().or(z.literal('')),
    referralCode: z.string().optional(),
}).refine((data) => data.password === data.confirmPassword, {
    message: t('accountRecovery.mismatch'),
    path: ["confirmPassword"],
});

export default function RegisterPage() {
    const { register, googleLogin } = useAuth();
    const { t } = useLanguage();
    const navigate = useNavigate();
    const { state } = useLocation();
    const [form, setForm] = useState({ name: '', email: '', password: '', confirmPassword: '', phone: '', referralCode: '' });
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [errors, setErrors] = useState({});

    // Auto-fill referral code from localStorage (captured from ?ref=CODE)
    useEffect(() => {
        const savedRef = localStorage.getItem('rq_referral_code');
        if (savedRef) {
            setForm(f => ({ ...f, referralCode: savedRef }));
        }
    }, []);

    const handleValidation = () => {
        try {
            setErrors({});
            registerSchema(t).parse(form);
            return true;
        } catch (err) {
            if (err instanceof z.ZodError) {
                // Zod v4 exposes `issues`; `.errors` was removed.
                const issues = err.issues || err.errors || [];
                const errs = {};
                issues.forEach((e) => {
                    errs[e.path[0]] = e.message;
                });
                setErrors(errs);
                // Show flash-like toast message for validation errors
                const firstError = issues[0];
                if (firstError) {
                    toast.error(firstError.message);
                }
            }
            return false;
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        if (!handleValidation()) return;

        try {
            setLoading(true);
            const { email, emailSent } = await register({
                name: form.name,
                email: form.email,
                password: form.password,
                phone: form.phone.trim() || undefined,
                referralCode: form.referralCode
            });
            if (emailSent === false) {
                toast.error(t('accountRecovery.noCode'));
            } else {
                toast.success(t('accountRecovery.registered'));
            }
            // Clear stored referral code after use
            localStorage.removeItem('rq_referral_code');
            navigate('/verify-email', { state: { from: state?.from, email, emailSent } });
        } catch (err) {
            const { data, status } = err.response || {};
            if (data?.needsVerification) {
                toast.error(t('accountRecovery.pending'));
                navigate('/verify-email', { state: { from: state?.from, email: form.email, emailSent: false } });
            } else if (err.code === 'ECONNABORTED' || err.code === 'ETIMEDOUT') {
                toast.error(t('accountRecovery.registerTimeout'));
            } else if (!err.response || [502, 503, 504].includes(status)) {
                toast.error(t('accountRecovery.registerUnavailable'));
            } else {
                toast.error(data?.message?.startsWith('Email already registered') ? t('accountRecovery.duplicate') : t('accountRecovery.registerFailed'));
            }
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleSuccess = useCallback(async (credentialResponse) => {
        try {
            const result = await googleLogin(credentialResponse.credential);
            if (result?.requiresVerification) {
                navigate('/verify-email', { state: { from: state?.from, email: result.email } });
                return;
            }
            toast.success(t('accountRecovery.welcome'));
            navigate(returnPath(state?.from), { replace: true });
        } catch {
            toast.error(t('accountRecovery.googleFailed'));
        }
    }, [googleLogin, navigate, t, state?.from]);
    const handleGoogleError = useCallback(() => toast.error(t('accountRecovery.googleFailed')), [t]);

    const update = (k, v) => setForm(f => ({ ...f, [k]: v }));

    return (
        <div className="account-entry">
            <div className="w-full max-w-xl">
                <Link to="/" className="flex items-center justify-center gap-2 mb-8 group">
                    <div className="relative">

                        <div className="relative w-10 h-10 rounded-xl bg-primary-500 flex items-center justify-center ">
                            <Zap className="w-5 h-5 text-white" fill="white" />
                        </div>
                    </div>
                    <span className="font-display font-bold text-2xl gradient-text">RentoQuick</span>
                </Link>

                <div className="bg-white rounded-2xl p-6 sm:p-8 border border-surface-200 shadow-sm">
                    <h1 className="text-3xl font-bold text-surface-900 mb-2">{t('common.register')}</h1>
                    <p className="text-surface-600 font-medium mb-6">{t('accountRecovery.join')}</p>

                    <form onSubmit={handleSubmit} className="space-y-6">
                        <div className="grid md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label htmlFor="register-name" className="text-sm font-semibold text-surface-800">{t('auth.name')}</label>
                                <input
                                    type="text"
                                    id="register-name" aria-invalid={Boolean(errors.name)} aria-describedby={errors.name ? "name-error" : undefined} value={form.name}
                                    onChange={(e) => update('name', e.target.value)}
                                    placeholder="Arjun Sharma"
                                    required
                                    minLength="2"
                                    title={t('accountRecovery.nameTooShort')}
                                    className={`w-full px-5 py-3 rounded-2xl bg-surface-50 border transition-all font-bold ${errors.name ? 'border-red-500 ring-4 ring-red-50' : 'border-surface-200 focus:border-primary-500 focus:ring-4 focus:ring-primary-50'}`}
                                />
                                {errors.name && <p id="name-error" role="alert" className="text-xs text-red-500 font-black uppercase tracking-tight px-1">{errors.name}</p>}
                            </div>
                            <div className="space-y-2">
                                <label htmlFor="register-phone" className="text-sm font-semibold text-surface-800">{t('auth.phone')}</label>
                                <input
                                    type="tel"
                                    id="register-phone" aria-invalid={Boolean(errors.phone)} aria-describedby={errors.phone ? "phone-error" : undefined} value={form.phone}
                                    onChange={(e) => update('phone', e.target.value)}
                                    placeholder="9876543210"
                                    pattern="[6-9][0-9]{9}"
                                    title={t('accountRecovery.invalidPhone')}
                                    className={`w-full px-5 py-3 rounded-2xl bg-surface-50 border transition-all font-bold ${errors.phone ? 'border-red-500 ring-4 ring-red-50' : 'border-surface-200 focus:border-primary-500 focus:ring-4 focus:ring-primary-50'}`}
                                />
                                {errors.phone && <p id="phone-error" role="alert" className="text-xs text-red-500 font-black uppercase tracking-tight px-1">{errors.phone}</p>}
                            </div>
                        </div>

                        <div className="space-y-2">
                            <label htmlFor="register-email" className="text-sm font-semibold text-surface-800">{t('auth.email')}</label>
                            <input
                                type="email"
                                id="register-email" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} value={form.email}
                                onChange={(e) => update('email', e.target.value)}
                                placeholder="you@example.com"
                                required
                                title={t('accountRecovery.invalidEmail')}
                                className={`w-full px-5 py-3 rounded-2xl bg-surface-50 border transition-all font-bold ${errors.email ? 'border-red-500 ring-4 ring-red-50' : 'border-surface-200 focus:border-primary-500 focus:ring-4 focus:ring-primary-50'}`}
                            />
                            {errors.email && <p id="email-error" role="alert" className="text-xs text-red-500 font-black uppercase tracking-tight px-1">{errors.email}</p>}
                        </div>

                        <div className="grid md:grid-cols-2 gap-4">
                            <div className="space-y-2">
                                <label htmlFor="register-password" className="text-sm font-semibold text-surface-800">{t('auth.password')}</label>
                                <div className="relative">
                                    <input
                                        type={showPassword ? 'text' : 'password'}
                                        id="register-password" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-error" : undefined} value={form.password}
                                        onChange={(e) => update('password', e.target.value)}
                                        required
                                        minLength="6"
                                        title={t('accountRecovery.short')}
                                        className={`w-full px-5 py-3 rounded-2xl bg-surface-50 border transition-all font-bold ${errors.password ? 'border-red-500 ring-4 ring-red-50' : 'border-surface-200 focus:border-primary-500 focus:ring-4 focus:ring-primary-50'}`}
                                    />
                                    <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-surface-300">
                                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                    </button>
                                </div>
                                {errors.password && <p id="password-error" role="alert" className="text-xs text-red-500 font-black uppercase tracking-tight px-1">{errors.password}</p>}
                            </div>
                            <div className="space-y-2">
                                <label htmlFor="register-confirmPassword" className="text-sm font-semibold text-surface-800">{t('accountRecovery.confirm')}</label>
                                <input
                                    type="password"
                                    id="register-confirmPassword" aria-invalid={Boolean(errors.confirmPassword)} aria-describedby={errors.confirmPassword ? "confirmPassword-error" : undefined} value={form.confirmPassword}
                                    onChange={(e) => update('confirmPassword', e.target.value)}
                                    required
                                    minLength="6"
                                    title={t('accountRecovery.confirm')}
                                    className={`w-full px-5 py-3 rounded-2xl bg-surface-50 border transition-all font-bold ${errors.confirmPassword ? 'border-red-500 ring-4 ring-red-50' : 'border-surface-200 focus:border-primary-500 focus:ring-4 focus:ring-primary-50'}`}
                                />
                                {errors.confirmPassword && <p id="confirmPassword-error" role="alert" className="text-xs text-red-500 font-black uppercase tracking-tight px-1">{errors.confirmPassword}</p>}
                            </div>
                        </div>

                        {/* Referral Code (Collapsible or just small input) */}
                        <div className="p-4 bg-primary-50 border border-primary-100 rounded-3xl group transition-all focus-within:ring-4 focus-within:ring-primary-50">
                            <div className="flex items-center gap-3 mb-2">
                                <Ticket className="w-4 h-4 text-primary-500" />
                                <label htmlFor="register-referralCode" className="text-xs font-black text-primary-600 uppercase tracking-widest">{t('accountRecovery.referral')}</label>
                            </div>
                            <input
                                id="register-referralCode" aria-invalid={Boolean(errors.referralCode)} aria-describedby={errors.referralCode ? "referralCode-error" : undefined} value={form.referralCode}
                                onChange={(e) => update('referralCode', e.target.value.toUpperCase())}
                                placeholder="E.G. RENTO100"
                                className="w-full bg-transparent border-none p-0 text-sm font-black text-primary-700 placeholder:text-primary-300 focus:ring-0 outline-none"
                            />
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full bg-primary-600 text-white py-4 rounded-2xl font-black text-lg flex items-center justify-center gap-2 hover:bg-primary-700 transition-all shadow-xl shadow-primary-500/20 disabled:opacity-50"
                        >
                            {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : <span>{t('common.register')}</span>}
                            {!loading && <ArrowRight className="w-5 h-5" />}
                        </button>
                    </form>

                    <div className="relative my-8">
                        <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-surface-100"></div></div>
                        <div className="relative flex justify-center text-xs font-black uppercase tracking-widest text-surface-400">
                            <span className="bg-white px-4">{t('accountRecovery.other')}</span>
                        </div>
                    </div>

                    <div className="flex justify-center">
                        <GoogleLogin
                            onSuccess={handleGoogleSuccess}
                            onError={handleGoogleError}
                            shape="pill"
                            theme="outline"
                            text="signup_with"
                            width="320"
                        />
                    </div>

                    <p className="text-center text-sm font-bold text-surface-500 mt-8">
                        Already have an account?{' '}
                        <Link to="/login" state={{ from: state?.from }} className="text-primary-600 hover:underline">{t('common.login')}</Link>
                    </p>
                </div>
            </div>
        </div>
    );
}
