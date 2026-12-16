import { useLanguage } from '../context/LanguageContext';
import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { BadgeCheck, ShieldCheck, Star } from 'lucide-react';
import { trustAPI } from '../api';

function useTrust(userId) {
    const [result, setResult] = useState(null);
    const [attempt, retry] = useState(0);
    useEffect(() => {
        if (!userId) return;
        const controller = new AbortController();
        trustAPI.get(userId, controller.signal).then(({ data }) => {
            if (!controller.signal.aborted) setResult({ userId, attempt, trust: data.trust });
        }).catch(error => {
            if (!controller.signal.aborted) setResult({ userId, attempt, missing: error.response?.status === 404 });
        });
        return () => controller.abort();
    }, [userId, attempt]);
    return { result: result?.userId === userId && result.attempt === attempt ? result : null, retry: () => retry(value => value + 1) };
}

const reviewLabel = stats => stats?.reviews && Number.isFinite(stats.rating)
    ? stats.rating.toFixed(1) + '/5 · ' + stats.reviews + (stats.reviews === 1 ? ' review' : ' reviews')
    : 'No ratings yet';

export function TrustPreview({ userId, side, compact = false }) {
    const { t } = useLanguage();
    const { result } = useTrust(userId);
    if (!userId) return null;
    const trust = result?.trust;
    const stats = trust?.[side];
    return <div className={compact ? 'mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs' : 'my-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm'}>
        {stats && <span className="inline-flex items-center gap-1"><Star className="size-4" aria-hidden="true" />{reviewLabel(stats)}</span>}
        {trust?.emailVerified && <span className="inline-flex items-center gap-1"><BadgeCheck className="size-4" aria-hidden="true" />{t("Email verified")}</span>}
        {trust?.phoneVerified && <span className="inline-flex items-center gap-1"><BadgeCheck className="size-4" aria-hidden="true" />Phone verified</span>}
        <Link className="font-semibold underline underline-offset-2" to={'/trust/' + userId}>{side === 'owner' ? t("Owner trust profile") : t("Renter trust profile")}</Link>
    </div>;
}

export function TrustSummary({ userId, page = false }) {
    const { t } = useLanguage();
    const { result, retry } = useTrust(userId);
    if (!userId) return null;
    const trust = result?.trust;
    return <section aria-label={t("Trust profile")} className="space-y-4 rounded-2xl border border-surface-200 bg-white p-4 text-surface-900 sm:p-6">
        <header className="flex items-center gap-2">
            <ShieldCheck className="size-5 text-primary-600" aria-hidden="true" />
            {page ? <h1 className="font-display text-2xl font-bold">{t("Trust profile")}</h1> : <h2 className="text-lg font-bold">Rental history and ratings</h2>}
        </header>
        {!result ? <p role="status">Loading trust profile…</p> : !trust ? <div>
            <p role="status">{result.missing ? 'Trust profile unavailable.' : 'Could not load the trust profile.'}</p>
            {!result.missing && <button type="button" className="underline" onClick={retry}>{t("Retry")}</button>}
        </div> : <>
            <div className="flex flex-wrap gap-2 text-sm">
                {[[trust.emailVerified, 'Email verified'], [trust.phoneVerified, 'Phone verified']].filter(([verified]) => verified)
                    .map(([, label]) => <span key={label} className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-3 py-1 text-emerald-800">
                        <BadgeCheck className="size-4" aria-hidden="true" />{label}
                    </span>)}
                {!trust.emailVerified && !trust.phoneVerified && <p className="text-surface-600">No verified contact badges</p>}
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
                {['owner', 'renter'].map(side => {
                    const stats = trust[side];
                    return <div key={side} className="min-w-0 space-y-2 rounded-xl bg-surface-50 p-4">
                        <h3 className="font-semibold">As {side === 'owner' ? 'an owner' : 'a renter'}</h3>
                        <p className="flex items-center gap-2 font-semibold"><Star className="size-4 text-amber-600" aria-hidden="true" />{reviewLabel(stats)}</p>
                        <dl className="space-y-1 text-sm">
                            <div className="flex justify-between gap-2"><dt>Completed rentals</dt><dd>{stats.completed}</dd></div>
                            <div className="flex justify-between gap-2"><dt>Cancelled by this account</dt><dd>{stats.cancelled}</dd></div>
                            {side === 'renter' && <div className="border-t border-surface-200 pt-2">
                                <dt>On-time returns</dt>
                                <dd>{stats.returns ? Math.round(100 * stats.onTime / stats.returns) + '% (' + stats.onTime + ' of ' + stats.returns + ')'
                                    : 'Insufficient return history'}</dd>
                            </div>}
                        </dl>
                    </div>;
                })}
            </div>
        </>}
    </section>;
}

export default function TrustPage() {
    const { id } = useParams();
    return <main className="mx-auto max-w-3xl px-4 py-8"><TrustSummary userId={id} page /></main>;
}
