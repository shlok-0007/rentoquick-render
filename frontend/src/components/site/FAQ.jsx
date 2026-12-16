import { useLanguage } from '../../context/LanguageContext';
import { useEffect, useState } from 'react';
import { HelpCircle, ChevronDown } from 'lucide-react';
import { marketplaceAPI } from '../../api';

export default function FAQ() {
    const { t } = useLanguage();
    const [openIdx, setOpenIdx] = useState(0);
    const [faqs, setFaqs] = useState([]);
    const [error, setError] = useState(false);
    useEffect(() => {
        const controller = new AbortController();
        marketplaceAPI.policies(controller.signal).then(({ data }) => setFaqs(data.policies))
            .catch(() => { if (!controller.signal.aborted) setError(true); });
        return () => controller.abort();
    }, []);

    return (
        <section id="faq" className="catalog-section">
            <div className="max-w-3xl mx-auto mb-12">
                <h2 className="mb-6">{t("Rental questions")}</h2>
                <div className="glass rounded-3xl border-white/50 shadow-sm overflow-hidden">
                    {!faqs.length && <p className="p-5" role="status">{error ? t("Policies are temporarily unavailable.") : t("Loading policies…")}</p>}
                    {faqs.map((faq, idx) => {
                        const isOpen = openIdx === idx;
                        return (
                            <div
                                key={idx}
                                className={`px-5 ${idx === faqs.length - 1 ? '' : 'border-b border-primary-500/10'}`}
                            >
                                <button
                                    aria-expanded={isOpen}
                                    onClick={() => setOpenIdx(isOpen ? -1 : idx)}
                                    className="w-full flex items-center justify-between gap-3 text-left py-5 group"
                                >
                                    <span className="flex items-center gap-3">
                                        <HelpCircle className={`w-5 h-5 shrink-0 transition-transform group-hover:scale-110 ${isOpen ? 'text-primary-500' : 'text-primary-500/70'}`} />
                                        <span className="text-base font-bold text-surface-950 group-hover:text-primary-500 transition-colors">
                                            {t(faq.question)}
                                        </span>
                                    </span>
                                    <ChevronDown className={`w-5 h-5 text-surface-800 shrink-0 transition-transform ${isOpen ? 'rotate-180 text-primary-500' : ''}`} />
                                </button>
                                <div
                                    className={`grid transition-all duration-300 ease-in-out ${isOpen ? 'grid-rows-[1fr] opacity-100 pb-5' : 'grid-rows-[0fr] opacity-0'}`}
                                >
                                    <div className="overflow-hidden">
                                        <p className="text-sm text-surface-800 leading-relaxed pl-8">
                                            {t(faq.answer)}
                                        </p>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        </section>
    );
}
