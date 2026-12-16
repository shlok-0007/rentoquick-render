import AccountLinks from './AccountLinks';
import { Link, useNavigate, useLocation } from 'react-router-dom';
import { useState, useEffect } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useLanguage } from '../../context/LanguageContext';
import { messagesAPI } from '../../api';
import {
    Menu, X, Search, Bell, ChevronDown, LogOut,
    User, Plus, MessageSquare,
    Zap, Bot, Sun, Moon,
} from 'lucide-react';

const navLinks = [
    { label: 'Browse', to: '/listings' },
    { label: 'How it works', to: '/#how-it-works' },
];

export default function Navbar() {
    const { user, isAuthenticated, logout, notifications, clearNotifications, socket, subscribeToPush } = useAuth();
    const { t, lang, setLang } = useLanguage();
    const navigate = useNavigate();
    const location = useLocation();
    const [dark, setDark] = useState(document.documentElement.dataset.theme === 'dark');
    const [menuOpen, setMenuOpen] = useState(false);
    const [dropOpen, setDropOpen] = useState(false);
    const [notifOpen, setNotifOpen] = useState(false);
    const [scrolled, setScrolled] = useState(false);
    const [search, setSearch] = useState('');
    const [unreadMsgCount, setUnreadMsgCount] = useState(0);

    useEffect(() => {
        const form = document.querySelector('.rental-search');
        if (!form) return;
        const observer = new IntersectionObserver(([entry]) => setScrolled(entry.boundingClientRect.bottom <= 64),
            { rootMargin: '-64px 0px 0px' });
        observer.observe(form);
        return () => observer.disconnect();
    }, [location.pathname]);

    useEffect(() => {
        function escape(event) {
            if (event.key !== 'Escape') return;
            const selector = notifOpen ? '.notice-button' : menuOpen ? '[aria-label="Toggle navigation"]' : '[aria-label="Account menu"]';
            if (notifOpen || menuOpen || dropOpen) document.querySelector(selector)?.focus();
            setMenuOpen(false);
            setNotifOpen(false);
            setDropOpen(false);
        }
        if (!menuOpen && !dropOpen && !notifOpen) return;
        function closeOutside(event) {
            if (event.target.closest('.market-nav')) return;
            setMenuOpen(false);
            setDropOpen(false);
            setNotifOpen(false);
        }
        document.addEventListener('keydown', escape);
        document.addEventListener('pointerdown', closeOutside);
        document.addEventListener('focusin', closeOutside);
        return () => {
            document.removeEventListener('keydown', escape);
            document.removeEventListener('pointerdown', closeOutside);
            document.removeEventListener('focusin', closeOutside);
        };
    }, [menuOpen, notifOpen, dropOpen]);

    const [menuKey, setMenuKey] = useState(location.key);
    if (menuKey !== location.key) {
        setMenuKey(location.key);
        setMenuOpen(false);
        setDropOpen(false);
        setNotifOpen(false);
    }

    // Fetch unread message count
    useEffect(() => {
        if (!isAuthenticated) return;
        messagesAPI.getConversations()
            .then(res => {
                const total = (res.data.conversations || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0);
                setUnreadMsgCount(total);
            })
            .catch(() => { });
    }, [isAuthenticated]);

    // Listen for real-time new_message to update badge
    useEffect(() => {
        if (!socket) return;
        const handleNewMsg = () => {
            messagesAPI.getConversations()
                .then(res => {
                    const total = (res.data.conversations || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0);
                    setUnreadMsgCount(total);
                })
                .catch(() => {});
        };
        const handleMsgsRead = () => {
            messagesAPI.getConversations()
                .then(res => {
                    const total = (res.data.conversations || []).reduce((sum, c) => sum + (c.unreadCount || 0), 0);
                    setUnreadMsgCount(total);
                })
                .catch(() => {});
        };
        socket.on('new_message', handleNewMsg);
        socket.on('messages_read', handleMsgsRead);
        return () => {
            socket.off('new_message', handleNewMsg);
            socket.off('messages_read', handleMsgsRead);
        };
    }, [socket]);

    const handleSearch = (e) => {
        e.preventDefault();
        if (search.trim()) navigate(`/listings?search=${encodeURIComponent(search.trim())}`);
    };

    const handleLogout = async () => {
        await logout();
        navigate('/');
    };

    const handleAuthRequired = (path) => {
        if (!isAuthenticated) {
            navigate('/login');
            return;
        }
        navigate(path);
    };

    return (
        <nav className={`market-nav fixed top-0 left-0 right-0 z-50 transition-shadow duration-300 ${scrolled ? 'glass shadow-lg shadow-primary-500/5' : 'bg-transparent'}`}>
            <div className="page-width">
                <div className="flex items-center justify-between h-16 md:h-18">
                    {/* Logo */}
                    <Link to="/" aria-label="RentoQuick home" className="flex items-center gap-2.5 group shrink-0">
                        <div className="relative">
                            <div className="absolute inset-0 bg-gradient-to-br from-primary-500 to-primary-300 rounded-xl blur-md opacity-50 group-hover:opacity-80 transition-opacity" />
                            <div className="relative w-10 h-10 rounded-xl bg-gradient-to-br from-primary-500 to-primary-300 flex items-center justify-center shadow-lg shadow-primary-500/30">
                                <Zap className="w-5 h-5 text-white" fill="white" />
                            </div>
                        </div>
                        <span className="font-display font-extrabold text-xl gradient-text tracking-tight">RentoQuick</span>
                    </Link>

                    {/* Desktop Search */}
                    <form onSubmit={handleSearch} className={location.pathname === "/listings" || (location.pathname === "/" && !scrolled) ? "hidden" : "hidden xl:flex items-center flex-1 max-w-md mx-8"}>
                        <div className="relative w-full group">
                            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-800 group-focus-within:text-primary-500 transition-colors" />
                            <input
                                type="text"
                                aria-label={t("Search listings")} placeholder={t("Search cameras, bikes, drones...")}
                                value={search}
                                onChange={(e) => setSearch(e.target.value)}
                                className="w-full pl-10 pr-4 h-10 rounded-xl text-sm input-dark bg-white/70 focus:bg-white"
                            />
                        </div>
                    </form>

                    <div className="header-tools">
                        <button aria-label={t("Switch language")} onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}>{lang === 'en' ? 'हिं' : 'EN'}</button>
                        <button aria-label={t("Dark mode")} aria-pressed={dark} onClick={() => {
                            const theme = dark ? 'light' : 'dark';
                            document.documentElement.dataset.theme = theme;
                            setDark(!dark);
                            localStorage.setItem('rq_theme', theme);
                        }}>{dark ? <Sun size={19} /> : <Moon size={19} />}</button>
                        {isAuthenticated && (
<div className="relative">
                                    <button
                                        aria-label={t("Notifications")} aria-expanded={notifOpen} onClick={() => { setNotifOpen(!notifOpen); setDropOpen(false); setMenuOpen(false); }}
                                        className="notice-button p-2 rounded-xl btn-ghost text-surface-800 hover:text-primary-500 relative"
                                    >
                                        <Bell className="w-5 h-5" />
                                        {notifications.filter(n => !n.isRead).length > 0 && (
                                            <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-primary-500 border-2 border-white pulse-glow" />
                                        )}
                                    </button>
                                    {notifOpen && (
                                        <div className="notice-panel absolute right-0 mt-2 w-80 glass rounded-2xl shadow-xl overflow-hidden border border-primary-500/10 scale-in-center">
                                            <div className="px-4 py-3 border-b border-primary-500/10 bg-primary-500/5 flex justify-between items-center">
                                                <span className="text-sm font-bold text-surface-950">{t("Notifications")}</span>
                                                <button onClick={() => clearNotifications()} className="text-[10px] font-bold text-primary-500 uppercase">{t("Clear All")}</button>
                                            </div>
                                            <div className="max-h-96 overflow-y-auto">
                                                {import.meta.env.VITE_VAPID_PUBLIC_KEY && (
                                                    <button type="button" className="p-3 text-sm" onClick={() => subscribeToPush(true)}>{t("Enable browser notifications")}</button>
                                                )}
                                                {notifications.length === 0 ? (
                                                    <div className="p-8 text-center text-surface-700 text-sm italic font-medium">{t("No new notifications")}</div>
                                                ) : (
                                                    notifications.slice(0, 8).map((n, i) => (
                                                        <button
                                                            key={n._id || i}
                                                            className="w-full text-left p-4 border-b border-primary-500/5 hover:bg-primary-500/5 transition-colors cursor-pointer"
                                                            onClick={() => {
                                                                if (n.link) navigate(n.link);
                                                                setNotifOpen(false);
                                                            }}
                                                        >
                                                            <p className="text-xs font-bold text-surface-950 mb-0.5">{n.title}</p>
                                                            <p className="text-xs text-surface-800 line-clamp-2 font-medium">{n.content}</p>
                                                        </button>
                                                    ))
                                                )}
                                            </div>
                                        </div>
                                    )}
                                </div>

                        )}
                    </div>
                    {/* Desktop Nav */}
                    <div className="hidden lg:flex items-center gap-1">
                        {!isAuthenticated && <Link to="/listings/new" className="list-action"><Plus size={17} /> {t("List an item")}</Link>}
                        {navLinks.map((link) => (
                            <a
                                key={t(link.label)}
                                aria-current={location.pathname === link.to ? 'page' : undefined} href={link.to}
                                className="px-3 py-2 text-sm font-semibold text-surface-800 hover:text-primary-500 transition-colors rounded-lg hover:bg-primary-500/5"
                            >
                                {t(link.label)}
                            </a>
                        ))}

                        {isAuthenticated && <Link to="/messages" aria-label={t('Messages') + ' (' + unreadMsgCount + ')' + ' unread'} title={t("Messages")} className="relative p-3">
                            <MessageSquare size={20} />
                            {unreadMsgCount > 0 && <span className="absolute top-0 right-0 rounded-full bg-primary-500 text-xs text-white px-1">{unreadMsgCount}</span>}
                        </Link>}
                        {isAuthenticated && <Link to="/assistant" aria-label={t("Rental assistant")} title={t("Rental assistant")}
                            aria-current={location.pathname === '/assistant' ? 'page' : undefined}
                            className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-surface-800 hover:bg-primary-50 hover:text-primary-700">
                            <Bot className="size-5 shrink-0" aria-hidden="true" /><span className="hidden xl:inline">{t("Rental assistant")}</span>
                        </Link>}
                        <div className="w-px h-6 bg-primary-500/10 mx-2" />

                        {isAuthenticated ? (
                            <>
                                {/* List item button */}
                                <button
                                    onClick={() => handleAuthRequired('/listings/new')}
                                    className="btn-coral ml-1 h-10 px-4 rounded-xl flex items-center gap-2 text-sm font-semibold"
                                >
                                    <Plus className="w-4 h-4" />
                                    {t("List Item")}
                                </button>

                                {/* User menu */}
                                <div className="relative">
                                    <button
                                        aria-label={t("Account menu")} aria-expanded={dropOpen} onClick={() => { setDropOpen(!dropOpen); setNotifOpen(false); }}
                                        className="flex items-center gap-2 ml-1 px-2 py-1.5 rounded-xl hover:bg-primary-500/5 transition-colors"
                                    >
                                        {user?.avatar ? (
                                            <img
                                                src={user.avatar}
                                                alt={user?.name || t("Profile")}
                                                className="w-8 h-8 rounded-full object-cover shadow-sm ring-2 ring-white"
                                                onError={(e) => {
                                                    // Fallback to gradient initial if the avatar URL fails to load
                                                    e.target.onerror = null;
                                                    e.target.style.display = 'none';
                                                    const fallback = e.currentTarget.nextElementSibling;
                                                    if (fallback) fallback.style.display = 'flex';
                                                }}
                                            />
                                        ) : null}
                                        <div
                                            className="w-8 h-8 rounded-full bg-gradient-to-br from-primary-500 to-primary-300 flex items-center justify-center text-xs font-bold text-white shadow-sm"
                                            style={{ display: user?.avatar ? 'none' : 'flex' }}
                                        >
                                            {user?.name?.[0]?.toUpperCase() || <User className="w-4 h-4" />}
                                        </div>
                                        <ChevronDown className={`w-3.5 h-3.5 text-surface-800 transition-transform ${dropOpen ? 'rotate-180' : ''}`} />
                                    </button>
                                    {dropOpen && (
                                        <div className="absolute right-0 mt-2 w-64 glass rounded-2xl shadow-xl overflow-y-auto max-h-[calc(100dvh-88px)] border border-primary-500/10 scale-in-center">
                                            <div className="px-4 py-3 border-b border-primary-500/10 bg-primary-500/5">
                                                <p className="text-sm font-bold text-surface-950 truncate">{user?.name}</p>
                                                <p className="text-xs text-surface-800 truncate font-medium">{user?.email}</p>
                                            </div>
                                            <AccountLinks admin={user?.role === 'admin'} />
                                            <button
                                                onClick={handleLogout}
                                                className="flex items-center gap-3 w-full px-4 py-2.5 text-sm text-primary-500 font-bold hover:bg-primary-500/10 transition-colors border-t border-primary-500/10"
                                            >
                                                <LogOut className="w-4 h-4" />
                                                {t('common.logout')}
                                            </button>
                                        </div>
                                    )}
                                </div>
                            </>
                        ) : (
                            <>
                                <Link to="/login" className="px-4 py-2 rounded-xl btn-ghost text-sm font-semibold ml-1">{t('common.login')}</Link>
                                <Link to="/register" className="btn-coral ml-1 h-11 px-5 flex items-center text-sm font-semibold">
                                    {t('common.register')}
                                </Link>
                            </>
                        )}
                    </div>

                    {/* Mobile menu button */}
                    <div className="flex lg:hidden items-center gap-1">
                        {isAuthenticated && <Link to="/messages" aria-label={t('Messages') + ' (' + unreadMsgCount + ')' + ' unread'} title={t("Messages")} className="relative p-3">
                            <MessageSquare size={20} />
                            {unreadMsgCount > 0 && <span className="absolute top-0 right-0 rounded-full bg-primary-500 text-xs text-white px-1">{unreadMsgCount}</span>}
                        </Link>}
                        <button aria-label={t("Toggle navigation")} aria-expanded={menuOpen} onClick={() => { setMenuOpen(!menuOpen); setNotifOpen(false); }} className="p-2 rounded-lg btn-ghost">
                            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
                        </button>
                    </div>
                </div>
            </div>

            {/* Mobile menu */}
            {menuOpen && (
                <div className="lg:hidden glass border-t border-primary-500/10">
                    <div className="px-4 py-4 space-y-2 max-h-[80vh] overflow-y-auto">
                        {location.pathname !== "/listings" && <form onSubmit={handleSearch} className="flex gap-2 mb-4">
                            <div className="relative flex-1">
                                <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-surface-800" />
                                <input
                                    type="text"
                                    aria-label={t("Search rentals")} placeholder={t("Search...")}
                                    value={search}
                                    onChange={(e) => setSearch(e.target.value)}
                                    className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm input-dark bg-white/60"
                                />
                            </div>
                            <button type="submit" className="btn-coral px-4 py-2.5 rounded-xl text-sm font-semibold">{t("Go")}</button>
                        </form>}
                        <Link to="/listings" className="block px-3 py-2.5 rounded-lg text-sm text-surface-800 font-semibold hover:bg-primary-500/5 hover:text-primary-500">{t("Browse Listings")}</Link>
                        {isAuthenticated ? (
                            <>
                                <button onClick={() => handleAuthRequired('/listings/new')} className="btn-coral w-full px-3 py-2.5 rounded-lg text-sm font-bold flex items-center gap-2 justify-center">
                                    <Plus className="w-4 h-4" /> {t("List an Item")}
                                </button>
                                <Link to="/assistant" className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-sm font-medium hover:bg-primary-500/5"><Bot className="size-4" aria-hidden="true" />{t("Rental assistant")}</Link>
                                <AccountLinks admin={user?.role === 'admin'} />
                                <button onClick={handleLogout} className="block w-full text-left px-3 py-2.5 rounded-lg text-sm text-primary-500 font-bold hover:bg-primary-500/10">{t("Sign Out")}</button>
                            </>
                        ) : (
                            <>
                                <Link to="/login" className="block px-3 py-2.5 rounded-lg text-sm text-surface-800 font-semibold hover:bg-primary-500/5">{t("Sign In")}</Link>
                                <Link to="/register" className="block px-3 py-2.5 rounded-lg text-sm font-bold text-primary-500 hover:bg-primary-500/5">{t("Get Started →")}</Link>
                            </>
                        )}
                    </div>
                </div>
            )}
        </nav>
    );
}
