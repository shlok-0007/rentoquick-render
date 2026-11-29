import { useEffect, useState } from 'react';
import { useParams } from 'react-router-dom';
import { trustAPI } from '../api';

export function TrustSummary({ userId }) {
    const [result, setResult] = useState(null);
    useEffect(() => {
        if (!userId) return;
        let current = true;
        trustAPI.get(userId).then(({ data }) => {
            if (current) setResult({ userId, trust: data.trust });
        }).catch(() => {
            if (current) setResult({ userId });
        });
        return () => { current = false; };
    }, [userId]);
    if (!userId) return null;
    if (result?.userId !== userId) return <p role="status">Loading trust profile…</p>;
    const trust = result.trust;
    if (!trust) return <p>Trust profile unavailable.</p>;
    return (
        <section aria-label="Trust profile" className="space-y-3 rounded-xl border p-4">
            <h2 className="font-bold">Rental history and ratings</h2>
            <p>{[trust.emailVerified && 'Email verified', trust.phoneVerified && 'Phone verified'].filter(Boolean).join(' · ') || 'No verified contact badges'}</p>
            <div className="grid gap-3 sm:grid-cols-2">
                {['owner', 'renter'].map(side => {
                    const stats = trust[side];
                    return <div key={side}>
                        <h3 className="font-semibold capitalize">{side}</h3>
                        <p>{stats.reviews ? stats.rating.toFixed(1) + '/5 from ' + stats.reviews + ' review(s)' : 'No ratings yet'}</p>
                        <p>{stats.completed} completed · {stats.cancelled} cancelled by this user</p>
                        {side === 'renter' && <p>{stats.returns
                            ? Math.round(100 * stats.onTime / stats.returns) + '% on time (' + stats.onTime + '/' + stats.returns + ')'
                            : 'On-time returns: insufficient history'}</p>}
                    </div>;
                })}
            </div>
        </section>
    );
}

export default function TrustPage() {
    const { id } = useParams();
    return <main className="mx-auto max-w-3xl p-6"><TrustSummary userId={id} /></main>;
}
