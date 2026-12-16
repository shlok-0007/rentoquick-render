import { useLanguage } from '../../context/LanguageContext';
import WorkspaceNav from './WorkspaceNav';
import { useEffect } from 'react';
import { NavLink, useLocation } from 'react-router-dom';
import { Compass, Heart, PlusCircle, CalendarDays, User } from 'lucide-react';
import { Component } from 'react';
import Navbar from './Navbar';
import Footer from './Footer';

class ErrorBoundary extends Component {
    constructor(props) {
        super(props);
        this.state = { hasError: false };
    }
    static getDerivedStateFromError() {
        return { hasError: true };
    }
    componentDidCatch(error, errorInfo) {
        console.error('ErrorBoundary caught:', error, errorInfo);
    }
    render() {
        if (this.state.hasError) {
            return (
                <div className="min-h-screen flex flex-col items-center justify-center bg-surface-50 p-8 text-center">
                    <div className="w-16 h-16 rounded-full bg-red-50 flex items-center justify-center mb-4">
                        <svg className="w-8 h-8 text-red-500" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
                            <path strokeLinecap="round" strokeLinejoin="round" d="M12 9v2m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                        </svg>
                    </div>
                    <h2 className="text-xl font-bold text-surface-950 mb-2">Something went wrong</h2>
                    <p className="text-surface-700 font-medium mb-6 max-w-sm">An unexpected error occurred. Please try refreshing the page.</p>
                    <button
                        onClick={() => window.location.reload()}
                        className="px-6 py-2.5 rounded-xl bg-primary-500 text-white font-semibold hover:bg-primary-600 transition-colors"
                    >
                        Refresh Page
                    </button>
                </div>
            );
        }
        return this.props.children;
    }
}

const shortcuts = [
    ['/listings', Compass, 'Explore'], ['/wishlist', Heart, 'Saved'],
    ['/listings/new', PlusCircle, 'List'], ['/bookings', CalendarDays, 'Bookings'],
    ['/profile', User, 'Profile'],
];

export default function Layout({ children }) {
    const { t } = useLanguage();
    const { pathname } = useLocation();
    useEffect(() => {
        if (!('IntersectionObserver' in window) || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
        const seen = new WeakSet();
        const observer = new IntersectionObserver(entries => {
            entries.filter(entry => entry.isIntersecting).forEach(({ target }, index) => {
                target.style.setProperty('--stagger', Math.min(index, 3) * 35 + 'ms');
                target.classList.add('reveal-card');
                observer.unobserve(target);
            });
        });
        const selector = '.catalog-card, .rental-guide, .category-grid a';
        function watch(node) {
            if (seen.has(node)) return;
            seen.add(node);
            observer.observe(node);
        }
        const main = document.getElementById('main');
        main.querySelectorAll(selector).forEach(watch);
        const changes = new MutationObserver(records => {
            for (const record of records) {
                for (const node of record.addedNodes) {
                    if (!(node instanceof Element)) continue;
                    if (node.matches(selector)) watch(node);
                    node.querySelectorAll(selector).forEach(watch);
                }
            }
        });
        changes.observe(main, { childList: true, subtree: true });
        return () => { changes.disconnect(); observer.disconnect(); };
    }, [pathname]);
    const focused = /^\/(messages|assistant|bookings|listings\/[^/]+)/.test(pathname);
    return (
        <div className={focused ? "min-h-screen flex flex-col" : "market-shell min-h-screen flex flex-col"}>
            <a className="skip" href="#main">{t("Skip to content")}</a>
            <Navbar />
            <main className="flex-1 pt-16" id="main" tabIndex={-1} key={pathname}>
                <WorkspaceNav pathname={pathname} />
                <ErrorBoundary>
                    {children}
                </ErrorBoundary>
            </main>
            {!focused && <>
                <Footer />
                <nav className="mobile-dock lg:hidden" aria-label={t("Shortcuts")}>
                    {shortcuts.map(([to, Icon, label]) => (
                        <NavLink key={to} to={to} end>
                            <Icon size={21} aria-hidden="true" />{t(label)}
                        </NavLink>
                    ))}
                </nav>
            </>}
        </div>
    );
}