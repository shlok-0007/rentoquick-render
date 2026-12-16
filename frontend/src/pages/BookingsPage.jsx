import { useLanguage } from '../context/LanguageContext';
import { useState, useEffect } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { bookingsAPI } from '../api';
import { BookingCardSkeleton } from '../components/common/Skeleton';
import BookingCard from '../components/bookings/BookingCard';
import Retry from '../components/ui/Retry';
import {
    BookOpen, Package
} from 'lucide-react';

const STATUS_TABS = ['all', 'pending', 'confirmed', 'active', 'completed', 'cancelled'];

export default function BookingsPage() {
    const { t } = useLanguage();
    const [query, setQuery] = useSearchParams();
    const tab = query.get('role') === 'received' ? 'received' : 'my';
    const statusFilter = STATUS_TABS.includes(query.get('status')) ? query.get('status') : 'all';
    const page = Math.max(1, parseInt(query.get('page'), 10) || 1);
    const [attempt, setAttempt] = useState(0);
    const [error, setError] = useState(false);
    const refresh = () => setAttempt(current => current + 1);
    const [myBookings, setMyBookings] = useState([]);
    const [receivedBookings, setReceivedBookings] = useState([]);

    const [hasNext, setHasNext] = useState(false);
    const requestKey = [tab, statusFilter, page, attempt].join(':');
    const [resolved, setResolved] = useState('');
    const loading = resolved !== requestKey;

    useEffect(() => {
        const params = { page, ...(statusFilter !== 'all' && { status: statusFilter }) };
        const fetcher = tab === 'my' ? bookingsAPI.getMy(params) : bookingsAPI.getReceived(params);
        let current = true;
        fetcher
            .then(res => {
                if (!current) return;
                setError(false);
                setHasNext(res.data.pagination?.hasNext || false);
                const bookings = res.data.bookings || [];
                if (tab === 'my') setMyBookings(bookings);
                else setReceivedBookings(bookings);
            })
            .catch(() => { if (current) setError(true); })
            .finally(() => { if (current) setResolved(requestKey); });
        return () => { current = false; };
    }, [tab, statusFilter, page, requestKey]);

    const handleStatusUpdate = (id, newStatus) => {
        const setter = tab === 'my' ? setMyBookings : setReceivedBookings;
        setter(prev => prev.map(b => b._id === id ? { ...b, status: newStatus } : b));
    };

    const bookings = tab === 'my' ? myBookings : receivedBookings;

    return (
        <div className="min-h-screen py-8 px-4">
            <div className="max-w-4xl mx-auto">
                <div className="flex items-center justify-between mb-8">
                    <div>
                        <h1 className="font-display text-3xl font-bold text-surface-950">{t("Bookings")}</h1>
                        <p role="status" className="text-surface-800 text-sm mt-1 font-medium">
                            {loading ? t("Loading bookings…") : error ? '' : bookings.length + ' ' + t(bookings.length === 1 ? 'booking' : 'bookings') + (hasNext || page > 1 ? ' ' + t('on this page') : '')}
                        </p>
                    </div>
                </div>

                {/* Main tabs */}
                <div className="booking-roles" role="group" aria-label="Booking role">
                    {['my', 'received'].map(role => (
                        <button
                            key={role} aria-pressed={tab === role}
                            onClick={() => setQuery({ role })}
                            className={`px-5 py-2 rounded-lg text-sm font-bold transition-all ${tab === role ? 'bg-primary-500 text-white shadow-md shadow-primary-500/20' : 'text-surface-700 hover:text-primary-500'}`}
                        >
                            {role === 'my' ? t("Renting") : t("Hosting")}
                        </button>
                    ))}
                </div>

                {/* Status filter */}
                <div className="mb-6 flex items-center gap-3 sm:hidden">
                    <label htmlFor="booking-status">{t("Status")}</label>
                    <select id="booking-status" className="input-dark flex-1 min-h-11 px-3 capitalize"
                        value={statusFilter} onChange={event => setQuery({ role: tab, status: event.target.value })}>
                        {STATUS_TABS.map(value => <option key={value} value={value}>{t(value[0].toUpperCase() + value.slice(1))}</option>)}
                    </select>
                </div>
                <div className="hidden sm:flex flex-wrap gap-2 mb-6">
                    {STATUS_TABS.map(s => (
                        <button
                            key={s} aria-pressed={statusFilter === s}
                            onClick={() => setQuery({ role: tab, status: s })}
                            className={`min-h-11 px-3 py-1.5 rounded-lg text-sm font-bold capitalize transition-all border-2 ${statusFilter === s ? 'bg-primary-500/10 text-primary-900 border-primary-500/20 shadow-sm' : 'glass text-surface-700 border-white/50 hover:bg-white/60'
                                }`}
                        >
                            {t(s[0].toUpperCase() + s.slice(1))}
                        </button>
                    ))}
                </div>

                {/* Booking list */}
                {error && !loading ? <Retry onRetry={refresh}>Bookings could not load.</Retry> : loading ? (
                    <div className="space-y-4">
                        {Array(3).fill(0).map((_, i) => <BookingCardSkeleton key={i} />)}
                    </div>
                ) : bookings.length === 0 && (statusFilter !== 'all' || page > 1) ? (
                    <div className="text-center py-12 glass rounded-3xl">
                        <h2 className="text-xl font-bold mb-5">{page > 1 ? t('No bookings on this page') : t('No bookings with this status')}</h2>
                        <button className="btn-primary" onClick={() => setQuery({ role: tab })}>
                            Show all {tab === 'my' ? t("rental") : 'hosting'} {t("bookings")}
                        </button>
                    </div>
                ) : bookings.length === 0 ? (
                    <div className="text-center py-20 glass rounded-3xl border-white/50 shadow-xl">
                        <BookOpen className="w-14 h-14 text-primary-300 mx-auto mb-4" />
                        <h3 className="text-xl font-bold text-surface-950 mb-2">{t("No bookings yet")}</h3>
                        <p className="text-surface-800 mb-6 font-medium">
                            {tab === 'my' ? t("Browse listings and book your first item!") : t("List an item to start receiving bookings.")}
                        </p>
                        <Link to={tab === 'my' ? '/listings' : '/listings/new'} className="inline-flex items-center gap-2 btn-primary px-6 py-3 rounded-xl font-semibold relative z-10 shadow-lg shadow-primary-500/20">
                            <span className="relative z-10">{tab === 'my' ? t("Browse Listings") : t("List an Item")}</span>
                        </Link>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {bookings.map(b => (
                            <BookingCard key={b._id} booking={b} onStatusUpdate={handleStatusUpdate} isOwner={tab === 'received'} onUpdate={refresh} />
                        ))}
                    </div>
                )}
                {(page > 1 || hasNext) && (
                    <nav aria-label="Booking pages" className="flex justify-center gap-4 mt-6">
                        <button disabled={loading || page === 1} onClick={() => { setQuery({ role: tab, status: statusFilter, page: page - 1 }); }}>{t("Previous")}</button>
                        <span>{t("Page")} {page}</span>
                        <button disabled={loading || !hasNext} onClick={() => { setQuery({ role: tab, status: statusFilter, page: page + 1 }); }}>{t("Next")}</button>
                    </nav>
                )}
            </div>
        </div>
    );
}