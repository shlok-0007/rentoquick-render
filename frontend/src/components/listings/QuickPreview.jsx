import { useLanguage } from '../../context/LanguageContext';
import ListingImage from '../common/ListingImage';
import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Eye } from 'lucide-react';
import { formatINR } from '../../lib/marketplaceFormat';
import { getDetailUrl } from '../../lib/cloudinary';
import Panel from '../ui/Panel';

export default function QuickPreview({ listing, to, origin }) {
    const { t } = useLanguage();
    const rail = useRef(null);
    const [index, setIndex] = useState(0);
    const photos = listing.images?.length ? listing.images : [{}];

    function move(delta) {
        rail.current.scrollLeft = (index + delta) * rail.current.clientWidth;
    }

    return (
        <Panel title={listing.title} onOpenChange={() => setIndex(0)}
            trigger={<button className="quick-look" aria-label={'Preview ' + listing.title}><Eye size={20} /></button>}>
            <div className="gallery-rail" ref={rail} onScroll={({ currentTarget }) =>
                setIndex(Math.round(currentTarget.scrollLeft / currentTarget.clientWidth))}>
                {photos.map((photo, i) => <ListingImage key={i} src={getDetailUrl(photo.url)}
                    alt={photo.alt || listing.title} loading="lazy" />)}
            </div>
            {photos.length > 1 && <div className="gallery-controls">
                <button className="icon-action" aria-label={t("Previous photo")} disabled={!index} onClick={() => move(-1)}><ChevronLeft /></button>
                <span aria-live="polite">{index + 1} / {photos.length}</span>
                <button className="icon-action" aria-label={t("Next photo")} disabled={index >= photos.length - 1} onClick={() => move(1)}><ChevronRight /></button>
            </div>}
            <p className="mt-4">{listing.location?.city} · <strong>{formatINR(listing.pricePerDay)} {t("/ day")}</strong></p>
            {listing.securityDeposit > 0 && <p>{formatINR(listing.securityDeposit)} {t("refundable deposit")}</p>}
            <p className="line-clamp-3 mt-3">{listing.description}</p>
            <div className="panel-actions"><Link className="btn-primary" to={to} state={origin}>{t("View full listing")}</Link></div>
        </Panel>
    );
}
