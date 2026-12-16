import { useLanguage } from '../../context/LanguageContext';
import { Search, CalendarCheck, ScanLine, ArrowUpRight } from 'lucide-react';
import { Link } from 'react-router-dom';

const steps = [
    [Search, 'Find your gear', 'Search by item and city. Compare photos, daily rates and deposits.'],
    [CalendarCheck, 'Choose your dates', 'Sign in to check availability and review the full price before booking.'],
    [ScanLine, 'Pick up and return', 'Message the owner to arrange pickup and confirm the handover with a QR code.'],
];

export default function HowItWorks() {
    const { t } = useLanguage();
    return (
        <section id="how-it-works" className="catalog-section scroll-mt-20">
            <div className="rental-guide">
                <h2>{t("How renting works")}</h2>
                <div className="grid md:grid-cols-3 gap-8 my-8">
                    {steps.map(([Icon, title, description]) => <div key={title}>
                        <Icon size={26} /><h3>{t(title)}</h3><p>{t(description)}</p>
                    </div>)}
                </div>
                <div className="flex flex-wrap items-center gap-4 justify-between border-t border-white/20 pt-6">
                    <strong>{t("Have gear to rent out?")}</strong>
                    <Link to="/listings/new">{t("List an item")} <ArrowUpRight size={18} /></Link>
                </div>
            </div>
        </section>
    );
}
