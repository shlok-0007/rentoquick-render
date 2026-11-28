import { useState, useEffect } from 'react';
import { useNavigate, Link, useLocation } from 'react-router-dom';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { authAPI } from '../api';
import toast from 'react-hot-toast';
import { ShieldCheck, Loader2, ArrowRight, RefreshCw } from 'lucide-react';

export default function VerifyEmailPage() {
    const { verifyEmail } = useAuth();
    const navigate = useNavigate();
    const location = useLocation();
    const { t } = useLanguage();
    const [otp, setOtp] = useState('');
    const [loading, setLoading] = useState(false);
    const [resending, setResending] = useState(false);
    const [email, setEmail] = useState(location.state?.email || '');
    const [emailSent, setEmailSent] = useState(location.state?.emailSent || false);
    const [timer, setTimer] = useState(location.state?.emailSent ? 60 : 0);
    const [accountMissing, setAccountMissing] = useState(false);

    useEffect(() => {
        let interval;
        if (timer > 0) {
            interval = setInterval(() => setTimer(prev => prev - 1), 1000);
        }
        return () => clearInterval(interval);
    }, [timer]);

    const handleSubmit = async (e) => {
        e.preventDefault();
        const fullOtp = otp;
        if (fullOtp.length !== 6) {
            toast.error(t('verifyEmail.codeRequired'));
            return;
        }

        try {
            setLoading(true);
            await verifyEmail(email.trim(), fullOtp);
            toast.success(t('verifyEmail.verified'));
            navigate('/');
        } catch (err) {
            if (err.response?.status === 404 && err.response.data?.message === 'User not found') {
                setAccountMissing(true);
                setEmailSent(false);
                return;
            }
            const message = err.response?.data?.message;
            const key = message === 'OTP expired' ? 'expired' : message === 'Invalid OTP' ? 'invalid' : 'failed';
            toast.error(t('verifyEmail.' + key));
        } finally {
            setLoading(false);
        }
    };

    const handleResend = async () => {
        if (timer > 0 || resending || loading || accountMissing || !email.trim()) return;
        try {
            setResending(true);
            await authAPI.resendOTP(email.trim());
            setEmailSent(true);
            setOtp('');
            toast.success(t('verifyEmail.sent'));
            setTimer(60);
        } catch (err) {
            if (err.response?.status === 404 && err.response.data?.message === 'User not found') {
                setAccountMissing(true);
                setEmailSent(false);
            } else {
                toast.error(t('verifyEmail.sendFailed'));
            }
        } finally {
            setResending(false);
        }
    };

    return (
        <div className="min-h-screen flex items-center justify-center px-4 py-20 bg-surface-50">
            <div className="absolute inset-0 -z-10 overflow-hidden">
                <div className="absolute top-1/4 left-1/4 w-96 h-96 bg-primary-500/10 rounded-full blur-3xl animate-pulse-glow" />
                <div className="absolute bottom-1/4 right-1/4 w-80 h-80 bg-primary-300/10 rounded-full blur-3xl animate-pulse-glow" style={{ animationDelay: '2s' }} />
            </div>

            <div className="w-full max-w-md text-center">
                <div className="inline-flex items-center justify-center w-20 h-20 rounded-3xl bg-white shadow-xl shadow-primary-500/10 border border-surface-100 mb-8">
                    <ShieldCheck className="w-10 h-10 text-primary-500" />
                </div>

                <h1 className="text-3xl font-black text-surface-900 mb-2">{t('verifyEmail.title')}</h1>
                <p className="text-surface-500 font-bold mb-8">
                    {t(emailSent ? 'verifyEmail.sent' : 'verifyEmail.requestCode')}
                </p>

                <div className="bg-white rounded-[2.5rem] p-8 border border-surface-100 shadow-2xl">
                    <form onSubmit={handleSubmit} className="space-y-8">
                        <label className="block text-left mb-3">
                            {t('verifyEmail.email')}
                            <input type="email" autoComplete="email" required value={email}
                                disabled={loading || resending}
                                onChange={e => {
                                    setEmail(e.target.value);
                                    setEmailSent(false);
                                    setAccountMissing(false);
                                    setOtp('');
                                }}
                                className="input-dark w-full p-3 rounded-xl" />
                        </label>
                        {accountMissing && (
                            <div className="text-left text-sm text-surface-700">
                                <p role="alert">{t('verifyEmail.accountMissing')}</p>
                                <Link to="/register" className="font-bold text-primary-700 underline">
                                    {t('verifyEmail.register')}
                                </Link>
                            </div>
                        )}
                        <label className="block text-left mb-4">
                            {t('verifyEmail.code')}
                            <input inputMode="numeric" autoComplete="one-time-code" value={otp}
                                onChange={e => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
                                className="input-dark w-full p-3 rounded-xl text-center tracking-widest" />
                        </label>

                        <button
                            type="submit"
                            disabled={loading || resending || accountMissing || !email || otp.length !== 6}
                            className="w-full bg-primary-600 text-white py-4 rounded-2xl font-black text-lg flex items-center justify-center gap-2 hover:bg-primary-700 transition-all shadow-xl shadow-primary-500/20 disabled:opacity-50"
                        >
                            {loading ? <Loader2 className="w-6 h-6 animate-spin" /> : <span>{t('verifyEmail.submit')}</span>}
                            {!loading && <ArrowRight className="w-5 h-5" />}
                        </button>
                    </form>

                    <div className="mt-8 flex flex-col items-center gap-4">
                        <button
                            onClick={handleResend}
                            disabled={timer > 0 || loading || resending || accountMissing || !email.trim()}
                            className="flex items-center gap-2 text-sm font-black text-surface-700 hover:text-primary-600 transition-colors disabled:opacity-50"
                        >
                            {resending ? <Loader2 className="w-4 h-4 animate-spin" /> : <RefreshCw className="w-4 h-4" />}
                            {t('verifyEmail.resend')} {timer > 0 && `(${timer}s)`}
                        </button>

                        <Link to="/login" className="text-sm font-bold text-surface-500 hover:underline">
                            {t('verifyEmail.login')}
                        </Link>
                    </div>
                </div>
            </div>
        </div>
    );
}
