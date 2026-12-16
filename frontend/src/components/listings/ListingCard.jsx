import { useLanguage } from '../../context/LanguageContext';
import ListingImage from '../common/ListingImage';
import QuickPreview from './QuickPreview';
import { Star, MapPin, Heart, ChevronLeft, ChevronRight } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useState, useEffect, useRef } from 'react';
import { useAuth } from '../../context/AuthContext';
import { authAPI } from '../../api';
import { formatINR } from '../../lib/marketplaceFormat';
import { getThumbnailUrl } from '../../lib/cloudinary';
import toast from 'react-hot-toast';

export default function ListingCard({ listing, resultsUrl, wishlist: propWishlist, startDate, endDate }) {
    const { t } = useLanguage();
    const { isAuthenticated, user, updateUser } = useAuth();
    const currentWishlist = propWishlist || user?.wishlist;
    const [wishlisted, setWishlisted] = useState(Boolean(currentWishlist?.includes(listing._id)));
    const [toggling, setToggling] = useState(false);

    useEffect(() => {
        setWishlisted(Boolean(currentWishlist?.includes(listing._id)));
    }, [currentWishlist, listing._id]);

    const dates = new URLSearchParams();
    if (startDate) dates.set('startDate', startDate);
    if (endDate) dates.set('endDate', endDate);

    const origin = resultsUrl ? { resultsUrl } : undefined;
    const to = { pathname: '/listings/' + (listing.slug || listing._id), search: dates.toString() };
    const photos = listing.images?.length ? listing.images : [{}];
    const [index, setIndex] = useState(0);
    const touch = useRef(null);
    const move = delta => setIndex(i => (i + delta + photos.length) % photos.length);

    const handleWishlist = async (e) => {
        e.preventDefault();
        e.stopPropagation();
        if (!isAuthenticated) {
            toast.error('Please sign in to save items');
            return;
        }
        try {
            setToggling(true);
            const res = await authAPI.toggleWishlist(listing._id);
            if (user) {
                updateUser({ ...user, wishlist: res.data.wishlist });
            }
            toast.success(res.data.added ? 'Added to wishlist' : 'Removed from wishlist');
        } catch {
            toast.error('Something went wrong');
        } finally {
            setToggling(false);
        }
    };

    return (
        <article className="catalog-card">
            <Link id={'item-' + listing._id} to={to} state={origin}>
                <div className="catalog-photo"
                    onTouchStart={e => { touch.current = e.touches[0]; }}
                    onTouchEnd={e => {
                        if (!touch.current || photos.length < 2) return;
                        const dx = e.changedTouches[0].clientX - touch.current.clientX;
                        const dy = e.changedTouches[0].clientY - touch.current.clientY;
                        if (Math.abs(dx) > Math.max(44, Math.abs(dy) * 1.5)) move(dx < 0 ? 1 : -1);
                    }}>
                    <ListingImage key={index} loading="lazy" src={getThumbnailUrl(photos[index]?.url)}
                        alt={photos[index]?.alt || listing.title} />
                </div>
                <div className="flex items-start justify-between gap-2 mt-3">
                    <h3 className="line-clamp-2 font-bold">{listing.title}</h3>
                    {listing.rating?.count > 0 && <span className="flex items-center gap-1 text-sm">
                        <Star size={14} fill="currentColor" />{Number(listing.rating.average || 0).toFixed(1)} ({listing.rating.count})
                    </span>}
                </div>
                <p className="flex gap-1 items-center my-1 text-sm text-surface-600">
                    <MapPin size={14} />{[listing.location?.city, listing.location?.state].filter(Boolean).join(', ')}
                </p>
                <p><strong>{formatINR(listing.pricePerDay)}</strong> {t("/ day")}</p>
                {listing.securityDeposit > 0 && <p className="text-sm text-surface-600">{formatINR(listing.securityDeposit)} {t("deposit")}</p>}
                {listing.availability?.isAvailable === false && <span className="text-amber-800">{t("Unavailable")}</span>}
            </Link>
            {photos.length > 1 && <div className="card-pager">
                <button aria-label={'Previous photo of ' + listing.title} onClick={() => move(-1)}><ChevronLeft /></button>
                <span aria-live="polite">{index + 1} / {photos.length}</span>
                <button aria-label={'Next photo of ' + listing.title} onClick={() => move(1)}><ChevronRight /></button>
            </div>}
            <QuickPreview listing={listing} to={to} origin={origin} />
            <button className="save-item" onClick={handleWishlist} disabled={toggling} aria-pressed={wishlisted}
                aria-label={(wishlisted ? 'Remove from wishlist: ' : 'Save: ') + listing.title}>
                <Heart size={19} fill={wishlisted ? 'currentColor' : 'none'} />
            </button>
        </article>
    );
}
