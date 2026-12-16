import { useLanguage } from '../../context/LanguageContext';
import { NavLink } from 'react-router-dom';
import { CalendarDays, Heart, Bookmark, Package, ChartColumn, UserRound, LifeBuoy } from 'lucide-react';

const links = [
    ['/bookings', CalendarDays, 'Bookings'], ['/my-listings', Package, 'My listings'],
    ['/analytics', ChartColumn, 'Earnings'], ['/wishlist', Heart, 'Wishlist'],
    ['/saved-searches', Bookmark, 'Search alerts'], ['/profile', UserRound, 'Profile'],
    ['/disputes', LifeBuoy, 'Disputes'],
];

export default function WorkspaceNav({ pathname }) {
    const { t } = useLanguage();
    if (!links.some(([path]) => path === pathname)) return null;
    return (
        <nav className="workspace-nav" aria-label={t("Your workspace")}>
            {links.map(([path, Icon, label]) => (
                <NavLink key={path} to={path} ref={node => {
                    if (node && path === pathname) node.parentElement.scrollLeft = node.offsetLeft - 16;
                }}>
                    <Icon size={17} />{t(label)}
                </NavLink>
            ))}
        </nav>
    );
}
