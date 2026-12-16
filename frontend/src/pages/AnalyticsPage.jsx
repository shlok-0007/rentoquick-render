import { useLanguage } from '../context/LanguageContext';
import { formatINR, formatRate } from '../lib/marketplaceFormat';
import { useState, useEffect } from 'react';
import { analyticsAPI } from '../api';
import { TrendingUp, DollarSign, Package, Calendar, ArrowUpRight, Star, Eye, BarChart3 } from 'lucide-react';
import toast from 'react-hot-toast';

export default function AnalyticsPage() {
    const { t } = useLanguage();
    const [stats, setStats] = useState(null);
    const [loading, setLoading] = useState(true);
    const [loadAttempt, setLoadAttempt] = useState(0);
    const [statementMonth, setStatementMonth] = useState(() => new Date().toISOString().slice(0, 7));
    const [exporting, setExporting] = useState(false);

    const downloadStatement = async event => {
        event.preventDefault();
        setExporting(true);
        try {
            const response = await analyticsAPI.getOwnerStatement(statementMonth);
            const url = URL.createObjectURL(response.data);
            const link = document.createElement('a');
            link.href = url;
            link.download = 'rentoquick-statement-' + statementMonth + '.csv';
            document.body.append(link);
            link.click();
            link.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
        } catch {
            toast.error('Could not download the statement');
        } finally {
            setExporting(false);
        }
    };

    useEffect(() => {
        analyticsAPI.getOwner()
            .then(({ data }) => setStats({ ...data.stats, monthlyRevenueData: data.monthlyRevenue, topListings: data.topListings, bookingTrends: data.bookingTrends }))
            .catch(() => toast.error('Failed to load analytics'))
            .finally(() => setLoading(false));
    }, [loadAttempt]);

    if (loading) return <div className="min-h-screen flex items-center justify-center bg-surface-50"><p role="status">Loading owner analytics…</p></div>;

    if (!stats) return <div className="mx-auto max-w-6xl space-y-2 p-6"><p role="alert">Could not load owner analytics.</p><button className="underline" onClick={() => { setLoading(true); setLoadAttempt(attempt => attempt + 1); }}>{t("Retry")}</button></div>;

    const finance = stats.finance;
    const currentMonth = stats.monthlyRevenueData?.find(row => row._id === new Date().toISOString().slice(0, 7));
    const monthlyRevenue = stats.monthlyRevenueData ? currentMonth?.revenue ?? 0 : undefined;
    const monthlyData = stats.monthlyRevenueData || [];
    const topListings = stats.topListings || [];
    const bookingTrends = stats.bookingTrends || [];
    const acceptanceRate = stats.acceptanceRate || 0;

    const cards = [
        { label: 'Completed net earnings · all time', value: formatINR(stats.totalEarnings), icon: DollarSign, color: 'text-emerald-500', bg: 'bg-emerald-50' },
        { label: 'Completed net · this month (UTC)', value: formatINR(monthlyRevenue), icon: TrendingUp, color: 'text-blue-500', bg: 'bg-blue-50' },
        { label: 'Pending net estimate · all time', value: formatINR(finance?.pending?.ownerNetEarnings), icon: Calendar, color: 'text-amber-600', bg: 'bg-amber-50' },
        { label: 'Pending net estimate · this month (UTC)', value: formatINR(stats.monthlyRevenueData ? currentMonth?.pending ?? 0 : undefined), icon: Calendar, color: 'text-amber-600', bg: 'bg-amber-50' },
        { label: 'Active rentals', value: stats.activeRentals || 0, icon: Calendar, color: 'text-amber-500', bg: 'bg-amber-50' },
        { label: 'Your Listings', value: stats.totalListings || 0, icon: Package, color: 'text-purple-500', bg: 'bg-purple-50' },
    ];

    const maxRevenue = monthlyData.reduce((m, d) => Math.max(m, d.revenue), 1);
    const maxBookings = bookingTrends.reduce((m, d) => Math.max(m, d.total), 1);

    const getMonthLabel = (dateStr) => {
        const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
        const [, month] = dateStr.split('-');
        return months[parseInt(month) - 1] ? months[parseInt(month) - 1] + ' ' + dateStr.slice(0, 4) : dateStr;
    };

    return (
        <div className="min-h-screen bg-surface-50 py-12 px-4 sm:px-6">
            <div className="max-w-6xl mx-auto">
                <header className="mb-10 text-center sm:text-left">
                    <h1 className="font-display text-4xl font-bold text-surface-950">Earnings and activity</h1>
                    <p className="text-surface-700 font-medium mt-2">Track your rental performance and maximize your earnings.</p>
                </header>

                <h2 className="mb-4 text-xl font-bold">Net earnings and rental activity</h2>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 mb-6">
                    {cards.map((c, i) => (
                        <div key={i} className="glass rounded-3xl p-6 border-white/50 shadow-xl overflow-hidden hover:translate-y-[-4px] transition-transform">
                            <div className={`w-12 h-12 rounded-2xl ${c.bg} flex items-center justify-center mb-4`}>
                                <c.icon className={`w-6 h-6 ${c.color}`} />
                            </div>
                            <p className="text-xs font-bold text-surface-700 uppercase tracking-wider">{c.label}</p>
                            <h2 className="text-2xl font-bold text-surface-950 mt-1">{c.value}</h2>
                        </div>
                    ))}
                </div>

                <section className="mb-8 grid gap-6 rounded-2xl border border-surface-200 bg-white p-4 sm:p-6 lg:grid-cols-2">
                    <div className="space-y-3">
                        <h2 className="font-bold">Completed rental breakdown · all time</h2>
                        <dl className="space-y-2 text-sm">
                            <div className="flex justify-between gap-3"><dt>{t("Rental subtotal")}</dt><dd>{formatINR(finance?.earned?.rentalSubtotal)}</dd></div>
                            <div className="flex justify-between gap-3"><dt>Recorded owner commission</dt><dd>{formatINR(finance?.earned?.ownerCommission)}</dd></div>
                        </dl>
                        <p className="text-sm text-surface-700">Owner commission on new bookings · {formatRate(stats.commissionSettings?.ownerCommissionRate)}</p>
                        {finance?.unknownLegacySplits > 0 && <p className="text-sm text-surface-700">{finance.unknownLegacySplits} historical transactions have an unavailable owner split.</p>}
                    </div>
                    <form onSubmit={downloadStatement} className="space-y-2">
                        <label className="block text-sm font-semibold">Statement month (UTC)
                            <input type="month" required value={statementMonth} onChange={e => setStatementMonth(e.target.value)} className="mt-1 block max-w-full rounded-lg border p-2" />
                        </label>
                        <button type="submit" disabled={exporting} className="btn-primary rounded-xl px-4 py-2">{exporting ? 'Downloading…' : 'Download CSV statement'}</button>
                        <p className="text-sm text-surface-700">Includes recorded booking charges and refund status.</p>
                    </form>
                </section>

                <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 mb-8">
                    {/* Revenue Chart */}
                    <div className="lg:col-span-2 glass rounded-3xl p-8 border-white/50 shadow-xl bg-gradient-to-tr from-white to-primary-500/5">
                        <div className="flex items-center justify-between mb-8">
                            <h3 className="font-bold text-xl text-surface-950 flex items-center gap-2">
                                <BarChart3 className="w-5 h-5 text-primary-500" /> Completed net earnings by month
                            </h3>
                            <span className="text-xs font-bold text-primary-500 bg-white px-3 py-1.5 rounded-full border border-primary-500/10 shadow-sm">Monthly</span>
                        </div>
                        {monthlyData.length > 0 ? (
                            <ul className="space-y-4" aria-label="Completed net earnings by UTC month">
                                {monthlyData.map(entry => <li key={entry._id}>
                                    <div className="flex flex-wrap justify-between gap-2 text-sm">
                                        <span>{getMonthLabel(entry._id)}</span>
                                        <span className="font-semibold">{formatINR(entry.revenue)} · {entry.count} {entry.count === 1 ? t("booking") : t("bookings")}</span>
                                    </div>
                                    <div className="mt-1 h-2 rounded-full bg-surface-100" aria-hidden="true">
                                        <div className="h-full rounded-full bg-primary-600" style={{ width: Math.max(entry.revenue, 0) / maxRevenue * 100 + '%' }} />
                                    </div>
                                </li>)}
                            </ul>
                        ) : (
                            <div className="h-64 flex items-center justify-center text-surface-700 font-medium">
                                <div className="text-center">
                                    <BarChart3 className="w-12 h-12 text-surface-300 mx-auto mb-3" />
                                    <p>No completed earnings history yet.</p>
                                </div>
                            </div>
                        )}
                    </div>

                    {/* Performance */}
                    <div className="glass rounded-3xl p-6 border-white/50 shadow-xl flex flex-col justify-between">
                        <div>
                            <h3 className="font-bold text-xl text-surface-950 mb-4">Performance</h3>
                            <div className="space-y-4">
                                <div className="p-4 rounded-2xl bg-white/60 border border-white">
                                    <div className="flex items-center justify-between mb-2">
                                        <span className="text-xs font-bold text-surface-700 uppercase">Acceptance Rate</span>
                                        <span className={`text-xs font-bold ${acceptanceRate >= 80 ? 'text-emerald-500' : acceptanceRate >= 50 ? 'text-amber-500' : 'text-red-500'}`}>{acceptanceRate}%</span>
                                    </div>
                                    <div className="w-full h-2 bg-surface-100 rounded-full overflow-hidden">
                                        <div className={`h-full rounded-full transition-all ${acceptanceRate >= 80 ? 'bg-emerald-500' : acceptanceRate >= 50 ? 'bg-amber-500' : 'bg-red-500'}`} style={{ width: `${acceptanceRate}%` }} />
                                    </div>
                                </div>
                                <div className="p-4 rounded-2xl bg-white/60 border border-white">
                                    <p className="text-[10px] font-bold text-primary-500 uppercase mb-1">Pro Tip</p>
                                    <p className="text-surface-800 text-sm leading-relaxed font-medium">Owners who use professional photos see a <span className="text-primary-500 font-bold">35% increase</span> in booking requests.</p>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>

                {/* Booking Trends + Top Listings */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
                    {/* Booking Trends */}
                    <div className="glass rounded-3xl p-6 border-white/50 shadow-xl">
                        <h3 className="font-bold text-lg text-surface-950 mb-6 flex items-center gap-2">
                            <TrendingUp className="w-5 h-5 text-blue-500" /> Booking Trends
                        </h3>
                        {bookingTrends.length > 0 ? (
                            <div className="h-48 flex items-end gap-3 px-2">
                                {bookingTrends.map((d, i) => (
                                    <div key={i} className="flex-1 flex flex-col justify-end h-full items-center gap-2">
                                        <span className="text-[10px] font-bold text-surface-700">{d.total}</span>
                                        <div
                                            className="w-full bg-primary-500 rounded-t-lg transition-all"
                                            style={{ height: `${maxBookings ? (d.total / maxBookings) * 82 : 0}%` }}
                                        />
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="h-48 flex items-center justify-center text-surface-400 font-medium text-sm">No booking trends yet</div>
                        )}
                        {bookingTrends.length > 0 && (<>
                            <div className="flex justify-between mt-3 px-2 text-[10px] font-bold text-surface-700 uppercase">
                                {bookingTrends.map((d, i) => (
                                    <span key={i}>{getMonthLabel(d._id)}</span>
                                ))}
                            </div>
                            <details className="mt-4">
                                <summary className="cursor-pointer py-2 font-semibold">Monthly booking counts</summary>
                                <table className="w-full text-left"><thead><tr><th>Month</th><th>{t("Bookings")}</th></tr></thead>
                                    <tbody>{bookingTrends.map(row => <tr key={JSON.stringify(row._id)}>
                                        <th scope="row">{getMonthLabel(row._id)}</th><td>{row.total}</td>
                                    </tr>)}</tbody>
                                </table>
                            </details>
                            </>
                        )}
                    </div>

                    {/* Top Performing Listings */}
                    <div className="glass rounded-3xl p-6 border-white/50 shadow-xl">
                        <h3 className="font-bold text-lg text-surface-950 mb-6 flex items-center gap-2">
                            <Star className="w-5 h-5 text-amber-500" /> Top Performing Listings
                        </h3>
                        {topListings.length > 0 ? (
                            <div className="space-y-3">
                                {topListings.map((listing, i) => (
                                    <div key={listing._id} className="flex items-center gap-3 p-3 rounded-xl bg-white/60 border border-white hover:bg-primary-500/5 transition-all">
                                        <span className="text-lg font-black text-surface-300 w-6 text-center">#{i + 1}</span>
                                        <img src={listing.images?.[0]?.url} className="w-10 h-10 rounded-lg object-cover shadow-sm" alt="" />
                                        <div className="flex-1 min-w-0">
                                            <p className="font-bold text-surface-950 text-sm truncate">{listing.title}</p>
                                            <p className="text-[10px] text-surface-700 font-medium">₹{listing.pricePerDay}{t("/day")}</p>
                                        </div>
                                        <div className="text-right flex-shrink-0">
                                            <div className="flex items-center gap-1 text-xs text-surface-700 font-medium">
                                                <Eye className="w-3 h-3" /> {listing.views || 0}
                                            </div>
                                            <div className="flex items-center gap-1 text-xs text-surface-700 font-medium">
                                                <Package className="w-3 h-3" /> {listing.totalRentals || 0}
                                            </div>
                                        </div>
                                    </div>
                                ))}
                            </div>
                        ) : (
                            <div className="text-center py-8 text-surface-400 font-medium text-sm">No listings yet</div>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
