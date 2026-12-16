import { useLanguage } from '../../context/LanguageContext';
import { useState, useEffect } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight, SlidersHorizontal } from 'lucide-react';
import { listingsAPI } from '../../api';
import ListingCard from '../listings/ListingCard';
import { ListingCardSkeleton } from '../common/Skeleton';


export default function FeaturedListings() {
    const { t } = useLanguage();
    const [featured, setFeatured] = useState([]);
    const [error, setError] = useState(false);
    const [loading, setLoading] = useState(true);
    const [activeTab, setActiveTab] = useState('All');

    useEffect(() => {
        listingsAPI.getFeatured()
            .then(res => {
                const data = res.data.listings || [];
                setFeatured(data);
            })
            .catch(() => {
                setError(true);
            })
            .finally(() => setLoading(false));
    }, []);

    const filterTabs = ['All', ...new Set(featured.map(item => item.category).filter(Boolean))];
    const filtered = featured.filter((l) => {
        if (activeTab === 'All') return true;
        return l.category === activeTab;
    });

    return (
        <section id="listings" className="catalog-section scroll-mt-24">
            <div className="max-w-7xl mx-auto">
                <div className="section-heading">
                    <h2>{t("Featured rentals")}</h2>
                    <Link to="/listings">{t("Browse all")} <ArrowRight size={17} /></Link>
                </div>
                {filterTabs.length > 1 && <div className="flex gap-2 mb-5 overflow-x-auto py-1">
                    {filterTabs.map(tab => (
                        <button className="category-pill" key={tab} aria-pressed={activeTab === tab}
                            onClick={() => setActiveTab(tab)}>{t(tab)}</button>
                    ))}
                </div>}
                {loading ? (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                        {Array(4).fill(0).map((_, i) => <ListingCardSkeleton key={i} />)}
                    </div>
                ) : filtered.length > 0 ? (
                    <div key={activeTab} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-5">
                        {filtered.slice(0, 8).map((listing) => (
                            <ListingCard key={listing._id} listing={listing} />
                        ))}
                    </div>
                ) : (
                    <div className="text-center py-20 glass rounded-3xl border-white/50">
                        <div className="w-16 h-16 rounded-2xl bg-primary-500/10 flex items-center justify-center mx-auto mb-4">
                            <SlidersHorizontal className="w-8 h-8 text-primary-500/60" />
                        </div>
                        <h3 className="text-xl font-bold mb-2 text-surface-950">{error ? t("Could not load listings") : t("No listings found")}</h3>
                        <p className="text-surface-800 mb-6 font-medium">{error ? t("Check your connection and try again.") : t("Try another category.")}</p>
                        <button onClick={() => error ? window.location.reload() : setActiveTab('All')} className="btn-coral px-6 py-2.5 rounded-xl text-sm font-semibold">
                            {error ? t("Retry") : t("Clear filters")}
                        </button>
                    </div>
                )}


            </div>
        </section>
    );
}
