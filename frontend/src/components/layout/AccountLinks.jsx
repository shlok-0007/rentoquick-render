import { Link, useLocation } from 'react-router-dom';
import { User, Package, BookOpen, Heart, ShieldAlert, BarChart3, Gavel, Bookmark, Inbox } from 'lucide-react';
import { useLanguage } from '../../context/LanguageContext';

export default function AccountLinks({ admin }) {
    const { t } = useLanguage();
    const { pathname, search } = useLocation();
    const hosting = new URLSearchParams(search).get('role') === 'received';
    const groups = [
        ['Renting', [
            ['/bookings', BookOpen, t('common.bookings')],
            ['/wishlist', Heart, 'Wishlist'],
            ['/saved-searches', Bookmark, 'Search alerts'],
        ]],
        ['Hosting', [
            ['/my-listings', Package, 'My listings'],
            ['/bookings?role=received&status=pending', Inbox, 'Incoming requests'],
            ['/analytics', BarChart3, 'Earnings'],
        ]],
        ['Account', [
            ['/profile', User, t('common.profile')],
            ['/disputes', Gavel, 'Disputes'],
            ...(admin ? [['/admin', ShieldAlert, 'Admin dashboard']] : []),
        ]],
    ];

    return <div className="account-links">
        {groups.map(([heading, links]) => <section key={heading}>
            <h2>{t(heading)}</h2>
            {links.map(([to, Icon, label]) => {
                const active = to.startsWith('/bookings')
                    ? pathname === '/bookings' && (hosting ? to.includes('?') && new URLSearchParams(search).get('status') === 'pending' : to === '/bookings')
                    : pathname === to;
                return <Link key={to} to={to} aria-current={active ? 'page' : undefined}>
                    <Icon size={17} aria-hidden="true" />{t(label)}
                </Link>;
            })}
        </section>)}
    </div>;
}
