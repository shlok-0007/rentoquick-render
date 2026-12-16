import { useLanguage } from '../context/LanguageContext';
import Panel from '../components/ui/Panel';
import DeleteAction from '../components/ui/DeleteAction';
import { Link } from 'react-router-dom';
import { formatINR, formatRate } from '../lib/marketplaceFormat';
import { useState, useEffect } from 'react';
import { adminAPI } from '../api';
import { Users, Package, BarChart3, CheckCircle, XCircle, ShieldAlert, Ban, UserCheck } from 'lucide-react';
import toast from 'react-hot-toast';

export default function AdminDashboard() {
    const { t } = useLanguage();
    const [stats, setStats] = useState(null);
    const [users, setUsers] = useState([]);
    const [listings, setListings] = useState([]);
    const [listingPage, setListingPage] = useState(1);
    const [hasMoreListings, setHasMoreListings] = useState(false);
    const [loadingListings, setLoadingListings] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loadAttempt, retryLoad] = useState(0);
    const [loadError, setLoadError] = useState(false);
    const [activeTab, setActiveTab] = useState('overview');

    useEffect(() => {
        let current = true;
        const fetchData = async () => {
            try {
                const [statsRes, listingsRes, usersRes] = await Promise.all([
                    adminAPI.getStats(),
                    adminAPI.getListings(),
                    adminAPI.getUsers()
                ]);
                if (!current) return;
                setStats(statsRes.data.stats);
                setListings(listingsRes.data.listings || []);
                setHasMoreListings(listingsRes.data.pagination?.hasNext || false);
                setUsers(usersRes.data.users || []);
            } catch {
                if (current) setLoadError(true);
            } finally {
                if (current) setLoading(false);
            }
        };
        fetchData();
        return () => { current = false; };
    }, [loadAttempt]);

    const openListingPage = async page => {
        setLoadingListings(true);
        try {
            const { data } = await adminAPI.getListings({ page });
            setListings(data.listings);
            setHasMoreListings(data.pagination.hasNext);
            setListingPage(page);
        } catch { toast.error('Could not load listings'); }
        finally { setLoadingListings(false); }
    };

    const handleApprove = async (id) => {
        try {
            await adminAPI.approveListing(id);
            setListings(prev => prev.map(l => l._id === id ? { ...l, isActive: true, moderationPending: false } : l));
            toast.success('Listing approved!');
        } catch {
            toast.error('Failed to approve listing');
            return false;
        }
    };

    const handleDeleteListing = async (id) => {
        await adminAPI.deleteListing(id);
        setListings(prev => prev.filter(l => l._id !== id));
        toast.success('Listing deleted');
    };

    const handleSuspendUser = async (id) => {
        try {
            await adminAPI.suspendUser(id);
            setUsers(prev => prev.map(u => u._id === id ? { ...u, isSuspended: true } : u));
            toast.success('User suspended');
        } catch {
            toast.error('Failed to suspend user');
            return false;
        }
    };

    const handleActivateUser = async (id) => {
        try {
            await adminAPI.activateUser(id);
            setUsers(prev => prev.map(u => u._id === id ? { ...u, isSuspended: false } : u));
            toast.success('User activated');
        } catch {
            toast.error('Failed to activate user');
            return false;
        }
    };

    if (loading) return <p role="status" className="p-6">Loading admin dashboard…</p>;
    if (loadError || !stats) return <div className="space-y-2 p-6"><p role="alert">Could not load the admin dashboard.</p>
        <button className="underline" onClick={() => { setLoading(true); setLoadError(false); retryLoad(value => value + 1); }}>{t("Retry")}</button></div>;

    const finance = stats.finance;
    const cards = [
        { label: 'Total Users', value: stats.totalUsers || 0, icon: Users, color: 'text-blue-500', bg: 'bg-blue-50' },
        { label: 'Total Listings', value: stats.totalListings || 0, icon: Package, color: 'text-purple-500', bg: 'bg-purple-50' },
        { label: 'Total Bookings', value: stats.totalBookings || 0, icon: BarChart3, color: 'text-emerald-500', bg: 'bg-emerald-50' },
    ];

    const tabs = [
        { id: 'overview', label: 'Overview' },
        { id: 'users', label: 'Users' },
        { id: 'listings', label: 'Listings' },
    ];

    return (
        <div className="min-h-screen bg-surface-50 py-10 px-4">
            <div className="max-w-7xl mx-auto">
                <header className="mb-8">
                    <h1 className="font-display text-4xl font-bold text-surface-950 flex items-center gap-3">
                        <ShieldAlert className="w-10 h-10 text-primary-500" />
                        {t("Admin dashboard")}
                    </h1>
                </header>

                {/* Stats Grid */}
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5 mb-8">
                    {cards.map((c, i) => (
                        <div key={i} className="glass rounded-3xl p-6 border-white/50 shadow-xl">
                            <div className={`w-14 h-14 rounded-2xl ${c.bg} flex items-center justify-center mb-4 shadow-sm`}>
                                <c.icon className={`w-7 h-7 ${c.color}`} />
                            </div>
                            <p className="text-sm font-bold text-surface-700 uppercase tracking-wider">{c.label}</p>
                            <h2 className="text-3xl font-bold text-surface-950 mt-1">{c.value}</h2>
                        </div>
                    ))}
                </div>

                <div className="mb-8 grid gap-4 lg:grid-cols-[1.3fr_1fr]">
                    <section className="space-y-4 rounded-2xl border border-surface-200 bg-white p-5">
                        <header>
                            <h2 className="font-semibold">Gross platform revenue · all time</h2>
                            <p className="mt-1 text-3xl font-bold tabular-nums">{formatINR(finance?.earned?.platformGrossRevenue)}</p>
                            <p className="mt-1 text-sm text-surface-700">Recognized after completion and verified payment, with applicable refund adjustments.</p>
                        </header>
                        <dl className="grid gap-3 border-t pt-4 sm:grid-cols-2">
                            {[
                                ['Recognized rental value', finance?.earned?.rentalSubtotal],
                                ['Owner commission revenue', finance?.earned?.ownerCommission],
                                ['Renter service fee revenue', finance?.earned?.renterServiceFee],
                                ['Historical platform fees', finance?.earned?.legacyFee],
                                ['Deposits on paid bookings', stats.revenue ? stats.revenue[0]?.deposit ?? 0 : undefined],
                                ['Paid booking volume', stats.revenue ? stats.revenue[0]?.total ?? 0 : undefined],
                            ].map(([label, amount]) => <div key={label}><dt className="text-sm text-surface-700">{label}</dt><dd className="font-semibold tabular-nums">{formatINR(amount)}</dd></div>)}
                        </dl>
                    </section>
                    <div className="space-y-4">
                        <section className="space-y-3 rounded-2xl border border-surface-200 bg-white p-5">
                            <h2 className="font-bold">Refunds and reconciliation</h2>
                            <dl className="space-y-1 text-sm">
                                {[
                                    ['Confirmed refunds', formatINR(finance?.refundAmount)],
                                    ['Processed refunds', finance?.refundCount],
                                    ['Pending refund decisions', finance?.refundDecisionCount],
                                    ['Unallocated partial refunds', finance?.unallocatedRefunds],
                                    ['Payments flagged for reconciliation', stats.paymentReconciliations],
                                    ['Cancelled transactions', finance?.cancellations],
                                ].map(([label, value]) => <div className="flex justify-between gap-4" key={label}><dt>{label}</dt><dd className="font-semibold">{value ?? t("Unavailable")}</dd></div>)}
                            </dl>
                            <Link className="inline-block text-sm font-semibold underline" to="/disputes">Review disputes and evidence</Link>
                        </section>
                        <section className="space-y-2 rounded-2xl border border-surface-200 bg-white p-5">
                            <h2 className="font-bold">Commission settings</h2>
                            <p className="text-sm text-surface-700">Server rates for new bookings</p>
                            <dl className="space-y-1 text-sm">
                                <div className="flex justify-between gap-4"><dt>{t("Owner commission")}</dt><dd>{formatRate(stats.commissionSettings?.ownerCommissionRate)}</dd></div>
                                <div className="flex justify-between gap-4"><dt>{t("Renter service fee")}</dt><dd>{formatRate(stats.commissionSettings?.renterServiceFeeRate)}</dd></div>
                            </dl>
                        </section>
                    </div>
                </div>
                {/* Tab Navigation */}
                <div className="flex flex-wrap gap-2 mb-8">
                    {tabs.map(tab => (
                        <button
                            key={tab.id} aria-pressed={activeTab === tab.id}
                            onClick={() => setActiveTab(tab.id)}
                            className={`px-5 py-2.5 rounded-xl text-sm font-bold transition-all ${activeTab === tab.id ? 'bg-primary-500 text-white shadow-md shadow-primary-500/20' : 'glass text-surface-700 hover:text-primary-500'}`}
                        >
                            {tab.label}
                        </button>
                    ))}
                </div>

                {/* Overview Tab */}
                {activeTab === 'overview' && (
                    <div className="space-y-6">
                        {/* Pending Listings */}
                        <section className="glass rounded-3xl border-white/50 shadow-xl overflow-hidden">
                            <div className="p-6 border-b border-primary-500/10 bg-primary-500/5">
                                <h2 className="font-bold text-xl text-surface-950 flex items-center gap-2">
                                    <Package className="w-5 h-5 text-primary-500" />
                                    Listing Moderation
                                </h2>
                            </div>
                            <div className="overflow-x-auto overscroll-contain">
                                <table className="w-full text-left text-sm">
                                    <thead className="bg-surface-100/50 text-[10px] font-bold uppercase text-surface-700 tracking-widest">
                                        <tr>
                                            <th className="px-6 py-4">Item</th>
                                            <th className="px-6 py-4">{t("Owner")}</th>
                                            <th className="px-6 py-4">{t("Status")}</th>
                                            <th className="px-6 py-4 text-right">Actions</th>
                                        </tr>
                                    </thead>
                                    <tbody className="divide-y divide-primary-500/5">
                                        {listings.filter(l => l.moderationPending && !l.isActive).map(listing => (
                                            <tr key={listing._id} className="hover:bg-primary-500/5 transition-colors">
                                                <td className="px-6 py-4">
                                                    <div className="flex items-center gap-3">
                                                        <img src={listing.images?.[0]?.url} className="w-10 h-10 rounded-xl object-cover shadow-sm" alt="" />
                                                        <div>
                                                            <p className="font-bold text-surface-950 text-sm line-clamp-1">{listing.title}</p>
                                                            <p className="text-[10px] text-surface-700 font-bold uppercase">₹{listing.pricePerDay}{t("/day")}</p>
                                                        </div>
                                                    </div>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <p className="text-sm font-bold text-surface-950">{listing.owner?.name}</p>
                                                    <p className="text-xs text-surface-700 font-medium">{listing.owner?.email}</p>
                                                </td>
                                                <td className="px-6 py-4">
                                                    <span className="badge status-pending font-bold text-[10px] uppercase">{t("Pending")}</span>
                                                </td>
                                                <td className="px-6 py-4 text-right">
                                                    <div className="flex gap-2 justify-end">
                                                        <AdminAction action="Approve" name={listing.title} onConfirm={() => handleApprove(listing._id)}
                                                            trigger={<button className="px-3 py-1.5 rounded-xl btn-primary text-xs font-bold shadow-lg shadow-primary-500/20 relative z-10">
                                                            <span className="relative z-10">Approve</span>
                                                        </button>} />
                                                        <DeleteAction name={listing.title} onDelete={() => handleDeleteListing(listing._id)} />
                                                    </div>
                                                </td>
                                            </tr>
                                        ))}
                                        {listings.filter(l => l.moderationPending && !l.isActive).length === 0 && (
                                            <tr>
                                                <td colSpan="4" className="px-6 py-12 text-center text-surface-700 font-medium italic">All caught up! No pending listings.</td>
                                            </tr>
                                        )}
                                    </tbody>
                                </table>
                            </div>
                        </section>

                        {/* Quick Insights */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <section className="glass rounded-3xl p-6 border-white/50 shadow-xl bg-gradient-to-br from-primary-500/10 to-transparent">
                                <h3 className="font-bold text-lg text-surface-950 mb-4">Quick Insights</h3>
                                <div className="space-y-4">
                                    <div className="p-4 rounded-2xl bg-white/60 border border-white">
                                        <p className="text-[10px] font-bold text-primary-500 uppercase mb-1">System Health</p>
                                        <p className="text-sm font-medium text-surface-950">Platform is <span className="text-emerald-500 font-bold">Operational</span>. {users.length} registered users.</p>
                                    </div>
                                    <div className="p-4 rounded-2xl bg-white/60 border border-white">
                                        <p className="text-[10px] font-bold text-amber-500 uppercase mb-1">Pending Reviews</p>
                                        <p className="text-sm font-medium text-surface-950">{listings.filter(l => l.moderationPending && !l.isActive).length} items waiting for manual review.</p>
                                    </div>
                                </div>
                            </section>
                        </div>
                    </div>
                )}

                {/* Users Tab */}
                {activeTab === 'users' && (
                    <section className="glass rounded-3xl border-white/50 shadow-xl overflow-hidden">
                        <div className="p-6 border-b border-primary-500/10 bg-primary-500/5">
                            <h2 className="font-bold text-xl text-surface-950 flex items-center gap-2">
                                <Users className="w-5 h-5 text-primary-500" />
                                User Management ({users.length})
                            </h2>
                        </div>
                        <div className="overflow-x-auto overscroll-contain">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-surface-100/50 text-[10px] font-bold uppercase text-surface-700 tracking-widest">
                                    <tr>
                                        <th className="px-6 py-4">User</th>
                                        <th className="px-6 py-4">Role</th>
                                        <th className="px-6 py-4">{t("Status")}</th>
                                        <th className="px-6 py-4">Joined</th>
                                        <th className="px-6 py-4 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-primary-500/5">
                                    {users.slice(0, 20).map(user => (
                                        <tr key={user._id} className="hover:bg-primary-500/5 transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    {user.avatar ? <img src={user.avatar} className="size-10 rounded-xl object-cover" alt="" /> : <span aria-hidden="true" className="grid size-10 place-items-center rounded-xl bg-surface-100">{user.name?.[0]}</span>}
                                                    <div>
                                                        <p className="font-bold text-surface-950 text-sm">{user.name}</p>
                                                        <p className="text-xs text-surface-700 font-medium">{user.email}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className={`badge font-bold text-[10px] uppercase ${user.role === 'admin' ? 'status-active' : 'status-pending'}`}>{user.role}</span>
                                            </td>
                                            <td className="px-6 py-4">
                                                <span className={`badge font-bold text-[10px] uppercase ${!user.isSuspended ? 'status-completed' : 'status-cancelled'}`}>
                                                    {!user.isSuspended ? t("Active") : 'Suspended'}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-xs text-surface-700 font-medium">
                                                {new Date(user.createdAt).toLocaleDateString()}
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                {user.role !== 'admin' && (
                                                    <div className="flex gap-2 justify-end">
                                                        {!user.isSuspended ? (
                                                            <AdminAction action="Suspend" name={user.email} onConfirm={() => handleSuspendUser(user._id)}
                                                            trigger={<button className="px-3 py-1.5 rounded-xl text-xs font-bold border-2 border-red-500/20 text-red-500 hover:bg-red-500/5 transition-all flex items-center gap-1">
                                                                <Ban className="w-3 h-3" /> Suspend
                                                            </button>} />
                                                        ) : (
                                                            <AdminAction action="Activate" name={user.email} onConfirm={() => handleActivateUser(user._id)}
                                                            trigger={<button className="px-3 py-1.5 rounded-xl text-xs font-bold btn-primary shadow-lg shadow-primary-500/20 relative z-10 flex items-center gap-1">
                                                                <span className="relative z-10"><UserCheck className="w-3 h-3" /> Activate</span>
                                                            </button>} />
                                                        )}
                                                    </div>
                                                )}
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}

                {activeTab === 'listings' && (listingPage > 1 || hasMoreListings) && (
                    <nav aria-label="Admin listing pages" className="flex justify-center gap-4 my-4">
                        <button disabled={loadingListings || listingPage === 1} onClick={() => openListingPage(listingPage - 1)}>{t("Previous")}</button>
                        <span>{t("Page")} {listingPage}</span>
                        <button disabled={loadingListings || !hasMoreListings} onClick={() => openListingPage(listingPage + 1)}>{t("Next")}</button>
                    </nav>
                )}
                {/* Listings Tab */}
                {activeTab === 'listings' && (
                    <section className="glass rounded-3xl border-white/50 shadow-xl overflow-hidden">
                        <div className="p-6 border-b border-primary-500/10 bg-primary-500/5">
                            <h2 className="font-bold text-xl text-surface-950 flex items-center gap-2">
                                <Package className="w-5 h-5 text-primary-500" />
                                {t("Listings")}
                            </h2>
                        </div>
                        <div className="overflow-x-auto overscroll-contain">
                            <table className="w-full text-left text-sm">
                                <thead className="bg-surface-100/50 text-[10px] font-bold uppercase text-surface-700 tracking-widest">
                                    <tr>
                                        <th className="px-6 py-4">Item</th>
                                        <th className="px-6 py-4">{t("Category")}</th>
                                        <th className="px-6 py-4">{t("Owner")}</th>
                                        <th className="px-6 py-4">{t("Status")}</th>
                                        <th className="px-6 py-4 text-right">Actions</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-primary-500/5">
                                    {listings.slice(0, 50).map(listing => (
                                        <tr key={listing._id} className="hover:bg-primary-500/5 transition-colors">
                                            <td className="px-6 py-4">
                                                <div className="flex items-center gap-3">
                                                    <img src={listing.images?.[0]?.url} className="w-10 h-10 rounded-xl object-cover shadow-sm" alt="" />
                                                    <div>
                                                        <p className="font-bold text-surface-950 text-sm line-clamp-1">{listing.title}</p>
                                                        <p className="text-[10px] text-surface-700 font-bold">₹{listing.pricePerDay}/day · {listing.totalRentals || 0} {t("rentals")}</p>
                                                    </div>
                                                </div>
                                            </td>
                                            <td className="px-6 py-4 text-xs text-surface-700 font-medium">{listing.category}</td>
                                            <td className="px-6 py-4 text-sm text-surface-950 font-medium">{listing.owner?.name}</td>
                                            <td className="px-6 py-4">
                                                <span className={`badge font-bold text-[10px] uppercase ${listing.isActive ? 'status-completed' : 'status-pending'}`}>
                                                    {listing.isActive ? t("Active") : listing.moderationPending ? t("Pending") : 'Inactive'}
                                                </span>
                                            </td>
                                            <td className="px-6 py-4 text-right">
                                                <div className="flex gap-2 justify-end">
                                                    {!listing.isActive && listing.moderationPending && (
                                                        <AdminAction action="Approve" name={listing.title} onConfirm={() => handleApprove(listing._id)}
                                                            trigger={<button className="px-3 py-1.5 rounded-xl btn-primary text-xs font-bold shadow-lg shadow-primary-500/20 relative z-10">
                                                            <span className="relative z-10">Approve</span>
                                                        </button>} />
                                                    )}
                                                    <DeleteAction name={listing.title} onDelete={() => handleDeleteListing(listing._id)} />
                                                </div>
                                            </td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </section>
                )}
            </div>
        </div>
    );
}
function AdminAction({ action, name, onConfirm, trigger }) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    async function confirm() {
        setBusy(true);
        try {
            if (await onConfirm() !== false) setOpen(false);
        } finally {
            setBusy(false);
        }
    }
    return <Panel title={action + ' ' + name + '?'} trigger={trigger}
        open={open} onOpenChange={value => { if (!busy) setOpen(value); }}>
        <p>{action === 'Approve' ? 'This listing will be visible in the marketplace.' :
            action === 'Suspend' ? 'This user will lose access to their account.' : 'This restores access to the account.'}</p>
        <div className="panel-actions">
            <button disabled={busy} onClick={() => setOpen(false)}>{t("Cancel")}</button>
            <button disabled={busy} className="btn-primary" onClick={confirm}>{busy ? t("Saving…") : action}</button>
        </div>
    </Panel>;
}
