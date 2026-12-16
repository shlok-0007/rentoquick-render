import { useLanguage } from '../../context/LanguageContext';
import { Link } from 'react-router-dom';

export default function Footer() {
    const { t } = useLanguage();
    return (
        <footer className="market-footer">
            <div className="page-width flex flex-wrap gap-5 items-center">
                <Link className="font-display font-extrabold text-xl mr-auto" to="/">RentoQuick</Link>
                <Link to="/listings">{t("Browse rentals")}</Link>
                <Link to="/listings/new">{t("List an item")}</Link>
                <Link to="/bookings">{t("Bookings")}</Link>
                <Link to="/messages">{t("Messages")}</Link>
                <Link to="/disputes">{t("Resolution center")}</Link>
            </div>
        </footer>
    );
}
