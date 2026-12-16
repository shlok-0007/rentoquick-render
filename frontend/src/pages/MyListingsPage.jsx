import { useLanguage } from '../context/LanguageContext';
import ListingImage from '../components/common/ListingImage';
import Retry from '../components/ui/Retry';
import DeleteAction from '../components/ui/DeleteAction';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { listingsAPI } from '../api';
import { ListingCardSkeleton } from '../components/common/Skeleton';
import toast from 'react-hot-toast';
import { Plus, Package, Edit, Eye, Inbox, Star, BarChart3 } from 'lucide-react';

function isAvailable(listing) {
    return !listing.moderationPending && listing.isActive !== false && listing.availability?.isAvailable;
}

export default function MyListingsPage() {
    const { t } = useLanguage();
    const [listings, setListings] = useState([]);
    const [failed, setFailed] = useState(false);
    const [loading, setLoading] = useState(true);

    useEffect(() => {
        listingsAPI.getMy()
            .then(res => setListings(res.data.listings || []))
            .catch(() => setFailed(true))
            .finally(() => setLoading(false));
    }, []);

    const handleDelete = async (id) => {
        await listingsAPI.delete(id);
        setListings(prev => prev.filter(l => l._id !== id));
        toast.success('Listing deleted');
    };

    if (failed) return <Retry onRetry={() => window.location.reload()}>{t("Could not load your listings.")}</Retry>;

    const available = listings.filter(isAvailable).length;
    const rated = listings.filter(item => item.rating?.count > 0);
    const avgRating = rated.length
        ? (rated.reduce((sum, item) => sum + item.rating.average, 0) / rated.length).toFixed(1)
        : '—';

    return (
        <div className="min-h-screen py-8 px-4">
            <div className="max-w-7xl mx-auto">
                {/* Header */}
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 mb-8">
                    <div>
                        <h1 className="font-display text-3xl font-bold gradient-text">{t("My Listings")}</h1>
                        <Link to="/analytics" className="back-results">{t("View earnings →")}</Link>
                    </div>
                    <div className="owner-actions">
                        <Link to="/bookings?role=received&status=pending"><Inbox size={18} />{t("Requests")}</Link>
                        <Link to="/listings/new" className="btn-primary"><Plus size={18} />{t("List an item")}</Link>
                    </div>
                </div>

                {/* Stats */}
                <div className="grid grid-cols-3 gap-2 sm:gap-4 mb-8">
                    {[
                        { label: 'Total Listings', value: listings.length, icon: Package, color: 'text-primary-500' },
                        { label: 'Available', value: available, icon: BarChart3, color: 'text-primary-500' },
                        { label: 'Avg rating', value: avgRating, icon: Star, color: 'text-amber-500' },
                    ].map(({ label, value, icon: Icon, color }) => (
                        <div key={label} className="glass rounded-2xl p-2 sm:p-5 break-words border-white/50 shadow-sm">
                            <Icon className={`w-5 h-5 ${color} mb-2`} />
                            <div className="text-xl font-bold text-surface-950">{loading ? '…' : value}</div>
                            <div className="text-xs text-surface-800 font-bold uppercase tracking-wider">{t(label)}</div>
                        </div>
                    ))}
                </div>

                {/* Listings */}
                {loading ? (
                    <div className="grid sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-5">
                        {Array(4).fill(0).map((_, i) => <ListingCardSkeleton key={i} />)}
                    </div>
                ) : listings.length === 0 ? (
                    <div className="text-center py-20 glass rounded-3xl border-white/50 shadow-xl">
                        <Package className="w-16 h-16 text-primary-300 mx-auto mb-4" />
                        <h2 className="text-xl font-bold text-surface-950 mb-2">No listings yet</h2>
                        <p className="text-surface-800 mb-6 font-medium">Start earning by listing your items</p>
                        <Link to="/listings/new" className="inline-flex items-center gap-2 btn-primary px-6 py-3 rounded-xl font-semibold relative z-10">
                            <Plus className="w-4 h-4 relative z-10" />
                            <span className="relative z-10">Create First Listing</span>
                        </Link>
                    </div>
                ) : (
                    <div className="space-y-4">
                        {listings.map((listing) => (
                            <div key={listing._id} className="inventory-row glass rounded-2xl p-4 flex gap-4 items-start group border-white/50 shadow-sm hover:shadow-md transition-all">
                                <ListingImage
                                    src={listing.images?.[0]?.url}
                                    alt={listing.title}
                                    className="w-24 h-20 rounded-xl object-cover flex-shrink-0 shadow-sm"
                                />
                                <div className="flex-1 min-w-0">
                                    <div className="flex flex-wrap items-start justify-between gap-2">
                                        <div>
                                            <h3 className="font-bold text-surface-950 line-clamp-1">{listing.title}</h3>
                                            <p className="text-sm text-surface-800 font-medium">{t(listing.category)} · {listing.location?.city}</p>
                                        </div>
                                        <span className={`badge flex-shrink-0 shadow-sm font-bold uppercase tracking-wider ${isAvailable(listing) ? 'bg-primary-500/10 text-primary-900 border-primary-500/20' : 'bg-surface-200 text-surface-800 border-surface-300'}`}>
                                            {listing.moderationPending ? t('Pending approval') : isAvailable(listing) ? t('Available') : t('Unavailable')}
                                        </span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-2">
                                        <span className="text-surface-950 font-bold">₹{listing.pricePerDay?.toLocaleString()}{t("/day")}</span>
                                        <span className="text-sm text-surface-800 font-medium">{listing.totalRentals ?? 0} {listing.totalRentals === 1 ? t("rental") : t("rentals")}</span>
                                        {listing.rating?.count > 0 && (
                                            <span className="text-sm text-amber-500 font-bold">⭐ {listing.rating.average}</span>
                                        )}
                                        <span className="text-sm text-surface-700 font-medium">{listing.views ?? 0} {listing.views === 1 ? 'view' : 'views'}</span>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 flex-shrink-0">
                                    <Link aria-label={"View " + listing.title} to={`/listings/${listing.slug || listing._id}`} className="p-2 rounded-lg btn-ghost text-surface-700 hover:text-primary-500 font-bold border-white/50">
                                        <Eye className="w-4 h-4" /> {t("View")}
                                    </Link>
                                    <Link aria-label={"Edit " + listing.title} to={`/listings/${listing._id}/edit`} className="p-2 rounded-lg btn-ghost text-surface-700 hover:text-primary-500 font-bold border-white/50">
                                        <Edit className="w-4 h-4" /> {t("Edit")}
                                    </Link>
                                    <DeleteAction name={listing.title} onDelete={() => handleDelete(listing._id)} />
                                </div>
                            </div>
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}
