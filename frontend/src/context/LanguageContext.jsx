import { createContext, useState, useContext, useEffect, useCallback, useMemo } from 'react';
import en from '../i18n/en.json';
import hi from '../i18n/hi.json';
import hindiLabels from '../i18n/hi-labels.json';

const LanguageContext = createContext(null);

const translations = { en, hi };

export const LanguageProvider = ({ children }) => {
    const [lang, setLang] = useState(() => localStorage.getItem('rq_lang') === 'hi' ? 'hi' : 'en');

    useEffect(() => {
        localStorage.setItem('rq_lang', lang);
        document.documentElement.lang = lang;
    }, [lang]);

    const t = useCallback((path) => {
        if (lang === 'hi' && Object.hasOwn(hindiLabels, path)) return hindiLabels[path];
        const lookup = dictionary => path.split('.').reduce((value, key) => value?.[key], dictionary);
        return lookup(translations[lang]) ?? lookup(en) ?? path;
    }, [lang]);

    const value = useMemo(() => ({ lang, setLang, t }), [lang, t]);

    return (
        <LanguageContext.Provider value={value}>
            {children}
        </LanguageContext.Provider>
    );
};

// eslint-disable-next-line react-refresh/only-export-components
export const useLanguage = () => {
    const context = useContext(LanguageContext);
    if (!context) throw new Error('useLanguage must be used within LanguageProvider');
    return context;
};