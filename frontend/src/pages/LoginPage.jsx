import { returnPath } from '../lib/returnPath';
import { useState, useCallback } from 'react';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { GoogleLogin } from '@react-oauth/google';
import toast from 'react-hot-toast';
import { Eye, EyeOff, Zap, ArrowRight, Loader2 } from 'lucide-react';
import { z } from 'zod';

const loginSchema = z.object({
    email: z.string().email('Valid email required'),
    password: z.string().min(1, 'Password is required'),
});

export default function LoginPage() {
    const { login, googleLogin } = useAuth();
    const { t } = useLanguage();
    const navigate = useNavigate();
    const { state } = useLocation();
    const [form, setForm] = useState({ email: '', password: '' });
    const [showPassword, setShowPassword] = useState(false);
    const [loading, setLoading] = useState(false);
    const [errors, setErrors] = useState({});

    const handleValidation = () => {
        try {
            setErrors({});
            loginSchema.parse(form);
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
                    toast.error(`${firstError.path[0].charAt(0).toUpperCase() + firstError.path[0].slice(1)}: ${firstError.message}`);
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
            const { requiresVerification } = await login(form.email, form.password);
            if (requiresVerification) {
                toast.success('Please verify your email to continue');
                // Pass the email so the verify page can show it and resend the OTP.
                navigate('/verify-email', { state: { from: state?.from, email: form.email } });
            } else {
                toast.success('Welcome back! 👋');
                navigate(returnPath(state?.from), { replace: true });
            }
        } catch (err) {
            toast.error(err.response?.data?.message || 'Login failed');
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
            toast.success('Welcome back! 👋');
            navigate(returnPath(state?.from), { replace: true });
        } catch {
            toast.error('Google login failed');
        }
    }, [googleLogin, navigate, state?.from]);
    const handleGoogleError = useCallback(() => toast.error('Google Login Failed'), []);

    const fillDemo = () => {
        if (!import.meta.env.DEV) return;
        setForm({ email: 'arjun@example.com', password: 'password123' });
    };

    return (
        <div className="account-entry">
            <div className="w-full max-w-md">
                <Link to="/" className="flex items-center justify-center gap-2 mb-8 group">
                    <div className="relative">

                        <div className="relative w-10 h-10 rounded-xl bg-primary-500 flex items-center justify-center ">
                            <Zap className="w-5 h-5 text-white" fill="white" />
                        </div>
                    </div>
                    <span className="font-display font-bold text-2xl gradient-text">RentoQuick</span>
                </Link>

                <div className="bg-white rounded-2xl p-6 sm:p-8 border border-surface-200 shadow-sm">
                    <h1 className="text-3xl font-bold text-surface-900 mb-2">{t('common.login')}</h1>
                    <p className="text-surface-600 font-medium mb-6">{t('auth.welcome_back') || 'Sign in to your account to continue'}</p>

                    <form onSubmit={handleSubmit} className="space-y-5">
                        <div className="space-y-2">
                            <label htmlFor="login-email" className="text-sm font-semibold text-surface-800">{t('auth.email')}</label>
                            <input
                                type="email"
                                id="login-email" autoComplete="email" aria-invalid={Boolean(errors.email)} aria-describedby={errors.email ? "email-error" : undefined} value={form.email}
                                onChange={(e) => setForm({ ...form, email: e.target.value })}
                                placeholder="you@example.com"
                                required
                                title="Please enter a valid email address"
                                className={`w-full px-5 py-4 rounded-2xl bg-surface-50 border transition-all font-bold ${errors.email ? 'border-red-500 ring-4 ring-red-50' : 'border-surface-200 focus:border-primary-500 focus:ring-4 focus:ring-primary-50'}`}
                            />
                            {errors.email && <p id="email-error" role="alert" className="text-xs text-red-500 font-black uppercase tracking-tight">{errors.email}</p>}
                        </div>

                        <div className="space-y-2">
                            <div className="flex justify-between items-center">
                                <label htmlFor="login-password" className="text-sm font-semibold text-surface-800">{t('auth.password')}</label>
                                <Link to="/forgot-password" size="sm" className="text-xs font-black text-primary-600 uppercase hover:underline">
                                    {t('auth.forgot_password') || 'Forgot?'}
                                </Link>
                            </div>
                            <div className="relative">
                                <input
                                    type={showPassword ? 'text' : 'password'}
                                    id="login-password" autoComplete="current-password" aria-invalid={Boolean(errors.password)} aria-describedby={errors.password ? "password-error" : undefined} value={form.password}
                                    onChange={(e) => setForm({ ...form, password: e.target.value })}
                                    placeholder="••••••••"
                                    required
                                    title="Password is required"
                                    className={`w-full px-5 py-4 pr-14 rounded-2xl bg-surface-50 border transition-all font-bold ${errors.password ? 'border-red-500 ring-4 ring-red-50' : 'border-surface-200 focus:border-primary-500 focus:ring-4 focus:ring-primary-50'}`}
                                />
                                <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} onClick={() => setShowPassword(!showPassword)} className="absolute right-4 top-1/2 -translate-y-1/2 text-surface-300 hover:text-primary-500 transition-colors">
                                    {showPassword ? <EyeOff className="w-5 h-5" /> : <Eye className="w-5 h-5" />}
                                </button>
                            </div>
                            {errors.password && <p id="password-error" role="alert" className="text-xs text-red-500 font-black uppercase tracking-tight">{errors.password}</p>}
                        </div>

                        <button
                            type="submit"
                            disabled={loading}
                            className="w-full bg-primary-600 text-white py-4 rounded-2xl font-black text-lg flex items-center justify-center gap-2 hover:bg-primary-700 transition-all shadow-xl shadow-primary-500/20 disabled:opacity-50"
                        >
                            {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : <span>{t('common.login')}</span>}
                            {!loading && <ArrowRight className="w-5 h-5" />}
                        </button>
                    </form>

                    <div className="relative my-8">
                        <div className="absolute inset-0 flex items-center"><div className="w-full border-t border-surface-100"></div></div>
                        <div className="relative flex justify-center text-xs font-black uppercase tracking-widest text-surface-400">
                            <span className="bg-white px-4">Or continue with</span>
                        </div>
                    </div>

                    <div className="flex justify-center">
                        <GoogleLogin
                            onSuccess={handleGoogleSuccess}
                            onError={handleGoogleError}
                            useOneTap
                            width="320"
                            theme="outline"
                            shape="pill"
                        />
                    </div>

                    <div className="mt-8 flex flex-col gap-4">
                        {import.meta.env.DEV && (
                            <button onClick={fillDemo} className="w-full py-4 rounded-2xl bg-surface-50 border border-surface-200 text-sm font-black text-surface-700 hover:bg-surface-100 transition-all">
                                🎭 {t('auth.use_demo') || 'Use Demo Account'}
                            </button>
                        )}

                        <p className="text-center text-sm font-bold text-surface-500">
                            {t('auth.no_account') || "Don't have an account?"}{' '}
                            <Link to="/register" state={{ from: state?.from }} className="text-primary-600 hover:underline">{t('common.register')}</Link>
                        </p>
                    </div>
                </div>
            </div>
        </div>
    );
}
