import { useLanguage } from '../context/LanguageContext';
import { filterError, filterQuery, readFilters } from '../lib/searchParams';
import * as Dialog from '@radix-ui/react-dialog';
import { useState, useEffect, useCallback, useRef, useMemo, useId, memo } from 'react';
import { useAuth } from '../context/AuthContext';
import { useSearchParams, useNavigate, Link } from 'react-router-dom';
import { listingsAPI, savedSearchesAPI } from '../api';
import ListingCard from '../components/listings/ListingCard';
import { ListingCardSkeleton } from '../components/common/Skeleton';
import {
    MapPin, Search, SlidersHorizontal, X, ChevronLeft, ChevronRight,
    Package, Filter, Bookmark, BookmarkCheck, MoreHorizontal
} from 'lucide-react';
import toast from 'react-hot-toast';
import { CATEGORIES, CONDITIONS } from '../data/categories';

const SORT_OPTIONS = [
    { value: '-createdAt', label: 'Newest First' },
    { value: 'pricePerDay', label: 'Price: Low to High' },
    { value: '-pricePerDay', label: 'Price: High to Low' },
    { value: '-rating.average', label: 'Top Rated' },
    { value: '-views', label: 'Most Popular' },
];

const FilterPanel = memo(function FilterPanel({ filters, updateFilter }) {
    const { t } = useLanguage();
    const fieldId = useId();
    return (
        <div className="filter-fields space-y-5">
            <label className="block">
                <span className="block text-xs font-bold uppercase mb-2">{t("Category")}</span>
                <select className="input-dark w-full text-sm px-2" value={filters.category}
                    onChange={event => updateFilter('category', event.target.value)}>
                    <option value="">{t("All categories")}</option>
                    {CATEGORIES.map(({ name }) => <option key={name} value={name}>{t(name)}</option>)}
                </select>
            </label>
            <fieldset>
                <legend className="text-xs font-bold uppercase mb-2">{t("Daily rate (₹)")}</legend>
                <div className="grid grid-cols-2 gap-2">
                    {['minPrice', 'maxPrice'].map(key => <label key={key} className="text-sm">
                        {key === 'minPrice' ? t("Minimum") : t("Maximum")}
                        <input type="number" min="0" inputMode="decimal" value={filters[key]}
                            onChange={event => updateFilter(key, event.target.value)}
                            className="input-dark w-full p-2 mt-1" />
                    </label>)}
                </div>
            </fieldset>
            {/* Availability Dates */}
            <div className="space-y-3">
                <p className="block text-xs font-bold text-surface-800 uppercase tracking-wider mb-2">{t("Availability")}</p>
                <div>
                    <label className="block text-[10px] text-surface-700 mb-1 font-bold" htmlFor={fieldId + "-start"}>{t("Pickup date")}</label>
                    <input
                        type="date"
                        id={fieldId + "-start"} value={filters.startDate}
                        onChange={(e) => updateFilter('startDate', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl input-dark text-sm bg-white/80"
                    />
                </div>
                <div>
                    <label className="block text-[10px] text-surface-700 mb-1 font-bold" htmlFor={fieldId + "-end"}>{t("Return date")}</label>
                    <input
                        type="date"
                        id={fieldId + "-end"} value={filters.endDate}
                        min={filters.startDate}
                        onChange={(e) => updateFilter('endDate', e.target.value)}
                        className="w-full px-3 py-2 rounded-xl input-dark text-sm bg-white/80"
                    />
                </div>
            </div>

            {filterError(filters) && <p className="text-sm text-red-700" role="status">{t(filterError(filters))}</p>}
            {/* Condition */}
            <div>
                <p className="block text-xs font-bold text-surface-800 uppercase tracking-wider mb-2">{t("Condition")}</p>
                <div className="flex flex-wrap gap-2">
                    {CONDITIONS.map((c) => (
                        <button
                            key={c.name} aria-pressed={filters.condition === c.name}
                            onClick={() => updateFilter('condition', filters.condition === c.name ? '' : c.name)}
                            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all border ${filters.condition === c.name ? `${c.bg} ${c.text} ${c.border}` : 'glass text-surface-800 hover:bg-primary-500/5 border-white/50'}`}
                        >
                            <span className="w-2 h-2 rounded-full" style={{ backgroundColor: c.color }} />
                            {t(c.name)}
                        </button>
                    ))}
                </div>
            </div>


        </div>
    );
});

// Windowed pagination helper
function PaginationControls({ currentPage, totalPages, onPageChange }) {
    const pages = useMemo(() => {
        if (totalPages <= 7) {
            return Array.from({ length: totalPages }, (_, i) => i + 1);
        }
        const pages = [];
        const delta = 2;
        const left = Math.max(2, currentPage - delta);
        const right = Math.min(totalPages - 1, currentPage + delta);

        pages.push(1);
        if (left > 2) pages.push('...');
        for (let i = left; i <= right; i++) pages.push(i);
        if (right < totalPages - 1) pages.push('...');
        pages.push(totalPages);
        return pages;
    }, [currentPage, totalPages]);

    return (
        <div className="flex items-center justify-center gap-2 mt-10">
            <button
                onClick={() => onPageChange(currentPage - 1)}
                disabled={currentPage <= 1}
                className="p-2 rounded-xl btn-ghost disabled:opacity-40"
            >
                <ChevronLeft className="w-5 h-5" />
            </button>
            {pages.map((p, i) =>
                p === '...' ? (
                    <span key={`ellipsis-${i}`} className="w-10 h-10 flex items-center justify-center text-surface-400 font-bold">
                        <MoreHorizontal className="w-4 h-4" />
                    </span>
                ) : (
                    <button
                        key={p}
                        onClick={() => onPageChange(p)}
                        className={`w-10 h-10 rounded-xl text-sm font-semibold transition-all ${p === currentPage ? 'btn-primary relative z-10' : 'btn-ghost'}`}
                    >
                        <span className="relative z-10">{p}</span>
                    </button>
                )
            )}
            <button
                onClick={() => onPageChange(currentPage + 1)}
                disabled={currentPage >= totalPages}
                className="p-2 rounded-xl btn-ghost disabled:opacity-40"
            >
                <ChevronRight className="w-5 h-5" />
            </button>
        </div>
    );
}

export default function ListingsPage() {
    const { t } = useLanguage();
    const { lang } = useLanguage();
    const { isAuthenticated } = useAuth();
    const navigate = useNavigate();
    const filterTrigger = useRef(null);
    const [searchParams, setSearchParams] = useSearchParams();
    const [listings, setListings] = useState([]);
    const [listingsError, setListingsError] = useState(false);
    const [pagination, setPagination] = useState({});
    const [loading, setLoading] = useState(true);
    const [draft, setDraft] = useState(null);
    const [savedKey, setSavedKey] = useState(null);
    const [searchSaving, setSearchSaving] = useState(false);
    const abortRef = useRef(null);
    const debounceRef = useRef(null);

    const [filters, setFilters] = useState(() => readFilters(searchParams));

    useEffect(() => {
        clearTimeout(debounceRef.current);
        setFilters(readFilters(searchParams));
        return () => clearTimeout(debounceRef.current);
    }, [searchParams]);

    const fetchListings = useCallback(async () => {
        // Cancel previous request
        if (abortRef.current) abortRef.current.abort();
        const controller = new AbortController();
        abortRef.current = controller;

        setLoading(true);
        try {
            const params = {};
            searchParams.forEach((v, k) => { if (v) params[k] = v; });
            setListingsError(false);
            const res = await listingsAPI.getAll(params, controller.signal);
            if (!controller.signal.aborted) {
                setListings(res.data.listings || []);
                setPagination(res.data.pagination || {});
            }
        } catch {
            if (!controller.signal.aborted) {
                setListings([]);
                setListingsError(true);
            }
        } finally {
            if (!controller.signal.aborted) {
                setLoading(false);
            }
        }
    }, [searchParams]);

    useEffect(() => {
        fetchListings();
        return () => abortRef.current?.abort();
    }, [fetchListings]);

    const updateFilter = (key, value) => {
        clearTimeout(debounceRef.current);
        const next = key === 'dates' ? { ...filters, startDate: '', endDate: '' } : { ...filters, [key]: value };
        setFilters(next);
        if (filterError(next)) return;
        const query = filterQuery(searchParams, next, key === 'page' ? value : 1);
        if (['search', 'city', 'minPrice', 'maxPrice'].includes(key)) {
            debounceRef.current = setTimeout(() => setSearchParams(query, { replace: true }), 300);
        } else {
            setSearchParams(query);
        }
    };



    const clearFilters = () => {
        clearTimeout(debounceRef.current);
        setFilters(readFilters(new URLSearchParams()));
        setSearchParams({});
    };

    const alertFilters = {
        search: filters.search,
        category: filters.category,
        city: filters.city,
        minPrice: filters.minPrice,
        maxPrice: filters.maxPrice,
        condition: filters.condition,
    };
    const alertKey = JSON.stringify(alertFilters);
    const searchSaved = savedKey === alertKey;

    const handleSaveSearch = async () => {
        if (!isAuthenticated) {
            const from = '/listings?' + filterQuery(searchParams, filters, filters.page);
            navigate('/login', { state: { from } });
            return;
        }
        try {
            setSearchSaving(true);
            const searchName = filters.category || filters.search || filters.city || 'My Search';
            await savedSearchesAPI.save({
                name: searchName,
                filters: alertFilters,
            });
            setSavedKey(alertKey);
            toast.success('Search saved! You\'ll get alerts for new matches.');
        } catch (err) {
            toast.error(err.response?.data?.message || 'Failed to save search');
        } finally {
            setSearchSaving(false);
        }
    };

    const chips = [
        ['category', filters.category && t(filters.category)],
        ['minPrice', filters.minPrice && 'Min ₹' + filters.minPrice],
        ['maxPrice', filters.maxPrice && 'Max ₹' + filters.maxPrice],
        ['dates', [filters.startDate, filters.endDate].filter(Boolean).join(' → ')],
        ['condition', filters.condition && t(filters.condition)],
    ].filter(([, label]) => label);
    const hasFilters = chips.length > 0 || filters.search || filters.city;
    const canSave = Object.values(alertFilters).some(Boolean);
    const count = pagination.total ?? 0;
    const error = filterError(filters);

    return (
        <div className="min-h-screen py-5 px-4 browse-page">
            <div className="max-w-7xl mx-auto">
                <div className="browse-heading">
                    <h1>{t("Browse rentals")}</h1>
                    <div>
                        {canSave && (
                            <button
                                onClick={handleSaveSearch}
                                disabled={searchSaving || searchSaved || Boolean(filterError(filters))}
                                className={`flex items-center gap-2 px-3 py-2 rounded-xl text-sm font-bold transition-all ${searchSaved ? 'text-emerald-600 border-2 border-emerald-500/20 bg-emerald-500/5' : 'text-primary-500 border-2 border-primary-500/20 hover:bg-primary-500/5'}`}
                            >
                                {searchSaved ? <BookmarkCheck className="w-4 h-4" /> : <Bookmark className="w-4 h-4" />}
                                {searchSaved ? t("Saved") : searchSaving ? t("Saving…") : isAuthenticated ? t("Save search") : t("Sign in to save")}
                            </button>
                        )}
                    </div>
                </div>
                {canSave && filters.startDate && <p className="save-note">{t("Search alerts exclude rental dates.")}</p>}
                {searchSaved && <Link className="block text-right underline mb-2" to="/saved-searches">{t("Manage search alerts")}</Link>}
                <div className="browse-search" role="search" aria-label={t("Find rentals")}>
                    <label>
                        <Search size={20} />
                        <input type="search" aria-label={t("Search items")} placeholder={t("Search cameras, bikes and more")}
                            value={filters.search} onChange={e => updateFilter('search', e.target.value)} />
                    </label>
                    <label>
                        <MapPin size={19} />
                        <input type="search" aria-label={t("City")} placeholder={t("Any city")}
                            value={filters.city} onChange={e => updateFilter('city', e.target.value)} />
                    </label>
                    <button className="lg:hidden btn-primary" aria-label={t("Filters")} aria-description={t('Active filters') + ' · ' + chips.length} aria-haspopup="dialog"
                        ref={filterTrigger} onClick={() => setDraft({ ...filters })}>
                        <Filter size={16} /> {t("Filters")} {chips.length > 0 && <span>({chips.length})</span>}
                    </button>
                </div>

                <div className="flex gap-8">
                    {/* Sidebar filters */}
                    <aside className="hidden lg:block w-[248px] flex-shrink-0">
                        <div className="glass rounded-2xl p-5 sticky top-24 max-h-[calc(100dvh-114px)] overflow-y-auto border-white/50 shadow-sm">
                            <div className="flex items-center justify-between mb-5">
                                <span className="font-bold text-surface-950 flex items-center gap-2">
                                    <SlidersHorizontal className="w-4 h-4 text-primary-500" /> {t("Filters")}
                                </span>
                            </div>
                            <FilterPanel filters={filters} updateFilter={updateFilter} />
                        </div>
                    </aside>

                    {/* Mobile Filters Drawer */}
                    <Dialog.Root open={Boolean(draft)} onOpenChange={open => { if (!open) setDraft(null); }}>
                        <Dialog.Portal>
                            <Dialog.Overlay className="filter-backdrop fixed inset-0 z-[60] bg-surface-950/40" />
                            <Dialog.Content onCloseAutoFocus={event => { event.preventDefault(); filterTrigger.current?.focus(); }} aria-describedby={undefined} className="filter-sheet fixed inset-x-0 bottom-0 z-[61] bg-white max-h-[90dvh] overflow-auto rounded-t-2xl px-5">
                                <div className="flex justify-between items-center py-4">
                                    <Dialog.Title className="text-xl font-bold">{t("Filters")}</Dialog.Title>
                                    <Dialog.Close aria-label={t("Cancel filters")} className="p-3"><X size={20} /></Dialog.Close>
                                </div>
                                {draft && <FilterPanel filters={draft}
                                    updateFilter={(key, value) => setDraft({ ...draft, [key]: value })}
                                />}
                                <div className="sticky bottom-0 bg-white flex gap-4 py-4 border-t">
                                    <button onClick={() => setDraft({ ...draft, category: '', condition: '', startDate: '', endDate: '', minPrice: '', maxPrice: '', sort: filters.sort })}>{t("Reset")}</button>
                                    <button className="btn-primary flex-1 py-3" disabled={!draft || Boolean(filterError(draft))} onClick={() => {
                                        clearTimeout(debounceRef.current);
                                        setSearchParams(filterQuery(searchParams, draft));
                                        setDraft(null);
                                    }}>{t("Apply filters")}</button>
                                </div>
                            </Dialog.Content>
                        </Dialog.Portal>
                    </Dialog.Root>

                    {/* Listings Grid */}
                    <div className="min-w-0 flex-1">
                        <div className="result-bar">
                            <p role="status">{error ? t("Check filters") : listingsError ? t("Results unavailable") : loading ? t("Searching…") :
                                lang === 'hi' ? t(count === 1 ? 'singleRental' : 'rentalCount').replace('{count}', count) : count + (count === 1 ? ' rental' : ' rentals')}</p>
                            <select aria-label={t("Sort listings")} value={filters.sort}
                                onChange={e => updateFilter('sort', e.target.value)}>
                                {SORT_OPTIONS.map(o => <option key={o.value} value={o.value}>{t(o.label)}</option>)}
                            </select>
                        </div>
                        {hasFilters && <div className="result-chips">
                            {chips.map(([key, label]) => (
                                <button key={key} onClick={() => updateFilter(key, '')} aria-label={t('Remove filter') + ' · ' + label}>
                                    {label} <X size={16} />
                                </button>
                            ))}
                            <button onClick={clearFilters}>{t("Clear all")}</button>
                        </div>}
                        {error ? <p role="status">{t(error)}</p> : listingsError ? (
                            <div className="py-12 text-center">
                                <p role="alert" className="mb-4">{t("We couldn’t load these rentals. Your filters are still here.")}</p>
                                <button type="button" className="btn-primary" onClick={fetchListings}>{t("Retry loading listings")}</button>
                            </div>
                        ) : loading ? (
                            <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
                                {Array(6).fill(0).map((_, i) => <ListingCardSkeleton key={i} />)}
                            </div>
                        ) : listings.length === 0 ? (
                            <div className="text-center py-20 glass rounded-2xl border-white/50">
                                <Package className="w-16 h-16 text-primary-300 mx-auto mb-4" />
                                <h3 className="text-xl font-bold text-surface-950 mb-2">{t("No listings found")}</h3>
                                <p className="text-surface-800 mb-6 font-medium">{t("Try adjusting your filters or search term.")}</p>
                                <button onClick={clearFilters} className="btn-primary px-6 py-2.5 rounded-xl text-sm relative z-10">
                                    <span className="relative z-10">{t("Clear Filters")}</span>
                                </button>
                            </div>
                        ) : (
                            <>
                                <div className="grid sm:grid-cols-2 xl:grid-cols-3 gap-5">
                                    {listings.map((l) => <ListingCard resultsUrl={"/listings?" + searchParams} key={l._id} listing={l} startDate={filters.startDate} endDate={filters.endDate} />)}
                                </div>

                                {/* Pagination */}
                                {pagination.totalPages > 1 && (
                                    <PaginationControls
                                        currentPage={filters.page}
                                        totalPages={pagination.totalPages}
                                        onPageChange={(p) => updateFilter('page', p)}
                                    />
                                )}
                            </>
                        )}
                    </div>
                </div>
            </div>
        </div>
    );
}
