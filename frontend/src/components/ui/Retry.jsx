import { useLanguage } from '../../context/LanguageContext';
export default function Retry({ children, onRetry }) {
    const { t } = useLanguage();
    return (
        <div className="status-box" role="alert">
            {children}
            <button type="button" onClick={onRetry}>{t("Try again")}</button>
        </div>
    );
}
