import { useLanguage } from '../../context/LanguageContext';
import { Link } from 'react-router-dom';
import { ArrowRight, ArrowUpRight } from 'lucide-react';
import { useState } from 'react';
import categories from '../../data/categories.json';

const collections = [
    ['Cameras', 'Cameras & Photography'],
    ['Electronics', 'Electronics & Gadgets'],
    ['Camping', 'Outdoor & Camping Gear'],
    ['Tools', 'Tools & Equipment'],
    ['Bikes & scooters', 'Vehicles - Bikes & Scooters'],
    ['Music', 'Musical Instruments'],
    ['Gaming', 'Gaming Consoles & Accessories'],
    ['Cars', 'Vehicles - Cars'],
    ['Furniture', 'Furniture - Sofas & Seating'],
    ['Fashion', 'Clothing & Fashion - Men'],
    ['Fitness', 'Sports & Fitness Equipment'],
    ['Books', 'Books & Textbooks'],
];

export default function Categories() {
    const { t } = useLanguage();
    const [expanded, setExpanded] = useState(false);
    return (
        <section id="categories" className="catalog-section">
            <div className="section-heading">
                <h2>{t("Browse by category")}</h2>
                <button aria-expanded={expanded} aria-controls="all-categories" onClick={() => setExpanded(!expanded)}>
                    {expanded ? t("Show less") : t("View all")} <ArrowRight size={17} />
                </button>
            </div>
            <div className="category-grid">
                {collections.slice(0, expanded ? 12 : 6).map(([label, category], index) => (
                    <Link key={label} to={label === 'Camping' ? '/listings?search=camping' : '/listings?category=' + encodeURIComponent(category)}>
                        <div className="product-window">
                            <img src={'/media/category-' + index + '.webp'} alt="" width="480" height="480" loading="lazy" />
                        </div>
                        <span>{t(label)}<ArrowUpRight size={16} /></span>
                    </Link>
                ))}
            </div>
            <div id="all-categories" hidden={!expanded}>
                <div className="flex flex-wrap gap-2 mt-6">
                    {categories.map(({ name }) => <Link className="category-pill" key={name}
                        to={'/listings?category=' + encodeURIComponent(name)}>{t(name)}</Link>)}
                </div>
            </div>
        </section>
    );
}
