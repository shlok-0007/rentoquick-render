import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import * as Popover from '@radix-ui/react-popover';
import { CalendarDays, MapPin, Search, ChevronLeft, ChevronRight } from 'lucide-react';
import { format, parseISO, addDays } from 'date-fns';
import cities from '../../data/cities.json';
import { useLanguage } from '../../context/LanguageContext';

const scenes = [
    ['ridge', 'photography', 'A photographer looking across a mountain valley at sunrise'],
    ['camp', 'camping', 'A tent and a packed rucksack beside a mountain lake'],
    ['music', 'music', 'An acoustic guitarist on a rooftop at sunset'],
];

export default function Hero() {
    const navigate = useNavigate();
    const { t } = useLanguage();
    const [scene, setScene] = useState(0);
    const [dates, setDates] = useState({ start: '', end: '' });
    const [draft, setDraft] = useState(dates);
    const today = format(new Date(), 'yyyy-MM-dd');
    const range = [dates.start, dates.end].filter(Boolean).map(day => format(parseISO(day), 'd MMM')).join(' – ');
    const invalid = draft.start || draft.end
        ? !draft.start || draft.start < today || draft.end <= draft.start : false;
    const [name, key, alt] = scenes[scene];

    function search(event) {
        event.preventDefault();
        const query = new URLSearchParams();
        for (const [field, value] of new FormData(event.currentTarget)) {
            if (value.trim()) query.set(field, value.trim());
        }
        if (dates.start && dates.end) {
            query.set('startDate', dates.start);
            query.set('endDate', dates.end);
        }
        navigate('/listings?' + query);
    }

    return (
        <section className="travel-hero">
            <div className="travel-scene">
                <picture key={name}>
                    <source media="(max-width: 760px)" srcSet={'/media/' + name + '-phone.webp'} />
                    <img src={'/media/' + name + '.webp'} width="1800" height="820" alt={alt} fetchPriority="high" />
                </picture>
                <div className="travel-copy">
                    <h1>{t('discovery.first')}<br /><em>{t('discovery.second')}</em></h1>
                    <p key={key} aria-live="polite">{t('discovery.' + key)}</p>
                </div>
                <div className="story-buttons">
                    <button aria-label={t("Previous scene")} onClick={() => setScene((scene + scenes.length - 1) % scenes.length)}><ChevronLeft /></button>
                    <span>{scene + 1} / {scenes.length}</span>
                    <button aria-label={t("Next scene")} onClick={() => setScene((scene + 1) % scenes.length)}><ChevronRight /></button>
                </div>
            </div>
            <form className="rental-search" onSubmit={search}>
                <label>
                    <Search /><span>{t('discovery.what')}<input name="search" list="item-ideas" placeholder={t('discovery.item')} /></span>
                </label>
                <datalist id="item-ideas">
                    {['Camera', 'Laptop', 'Drill', 'Camping', 'Guitar', 'Headphones', 'Bike'].map(item => <option key={item}>{item}</option>)}
                </datalist>
                <label>
                    <MapPin /><span>{t('discovery.where')}<input name="city" list="cities" placeholder={t('discovery.city')} /></span>
                </label>
                <datalist id="cities">{cities.map(city => <option key={city.id} value={city.name}>{city.state}</option>)}</datalist>
                <Popover.Root onOpenChange={open => { if (open) setDraft(dates); }}>
                    <Popover.Trigger type="button" className="date-trigger">
                        <CalendarDays /><span>{t('discovery.when')}<small>{range || t('discovery.dates')}</small></span>
                    </Popover.Trigger>
                    <Popover.Portal>
                        <Popover.Content className="date-panel" sideOffset={12} collisionPadding={12} aria-label={t("Rental dates")}>
                            <label>{t("Pickup date")}<input type="date" min={today} value={draft.start} onChange={event => {
                                const start = event.target.value;
                                setDraft({ start, end: start < draft.end ? draft.end : '' });
                            }} /></label>
                            <label>{t("Return date")}<input type="date" min={draft.start ? format(addDays(parseISO(draft.start), 1), 'yyyy-MM-dd') : today}
                                value={draft.end} onChange={event => setDraft({ ...draft, end: event.target.value })} /></label>
                            {invalid && <p role="status">{t("Choose a pickup date and a later return date.")}</p>}
                            <div className="flex items-center justify-between">
                                <button type="button" className="underline" onClick={() => setDraft({ start: '', end: '' })}>{t("Clear dates")}</button>
                                <Popover.Close>{t("Cancel")}</Popover.Close>
                                <Popover.Close disabled={invalid} onClick={() => setDates(draft)} className="btn-primary px-5 py-3">{t("Apply")}</Popover.Close>
                            </div>
                        </Popover.Content>
                    </Popover.Portal>
                </Popover.Root>
                <button className="search-action" type="submit"><Search size={19} />{t('discovery.search')}</button>
            </form>
        </section>
    );
}
