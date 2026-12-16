import { useLanguage } from '../../context/LanguageContext';
import { useState } from 'react';

export default function ListingImage({ src, alt, ...props }) {
    const { t } = useLanguage();
    const [failed, setFailed] = useState(null);
    const missing = !src || failed === src;
    return <img {...props} src={missing ? '/media/unavailable.svg' : src}
        alt={missing ? t("Photo unavailable") : alt}
        onError={missing ? undefined : () => setFailed(src)} />;
}
