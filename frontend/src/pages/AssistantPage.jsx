import { useLanguage } from '../context/LanguageContext';
import { useEffect, useRef, useState } from 'react';
import { Link, useLocation, useSearchParams } from 'react-router-dom';
import { ArrowUpRight, CalendarDays, MessageSquare } from 'lucide-react';
import { assistantAPI } from '../api';
import { formatINR, formatRentalDate } from '../lib/marketplaceFormat';

const prompts = [
    ['Find an item', 'Find me a laptop for 5 days under ₹3,000.'],
    ['Check availability', 'Can I rent a camera from Friday to Sunday?'],
    ['Check earnings', 'How much can I earn this month?'],
    ['Rental policies', 'How do security deposits work?'],
];
const summaryFields = [
    ['item', 'Item'], ['pickup', 'Pickup', formatRentalDate], ['returnDate', 'Return', formatRentalDate],
    ['status', 'Booking status'], ['paymentStatus', 'Payment status'],
    ['totalPayable', 'Total payable', formatINR], ['deposit', 'Refundable deposit', formatINR],
    ['month', 'Reporting month (UTC)'], ['completedNet', 'Completed net earnings', formatINR],
    ['pendingEstimatedNet', 'Pending net estimate', formatINR], ['listing', 'Your listing'],
    ['listedDailyRate', 'Your daily rate', formatINR], ['suggestedDailyRate', 'Suggested daily rate', formatINR],
    ['comparableAskingSample', 'Comparable listings'], ['averageBookedDailyRate', 'Average booked daily rate', formatINR],
    ['bookedSample', 'Completed bookings in sample'], ['visibility', 'Listing visibility'],
    ['blockedUpcomingDates', 'Blocked upcoming dates'], ['views', 'Recorded views'], ['bookingRequests', 'Booking requests'],
];
const describeStatus = value => typeof value === 'string' ? value.replaceAll('_', ' ') : value;

function ListingResult({ item }) {
    const { t } = useLanguage();
    const available = item.availability === 'Available';
    return <article className="min-w-0 space-y-3 rounded-xl border border-surface-200 p-4">
        <div className="flex justify-between gap-3">
            <Link className="font-bold underline-offset-2 hover:underline" to={item.link}>{item.title}</Link>
            <ArrowUpRight className="size-4 shrink-0 text-primary-600" aria-hidden="true" />
        </div>
        {[item.city, item.condition].filter(Boolean).length > 0 && <p className="text-sm text-surface-700">{[item.city, item.condition].filter(Boolean).join(' · ')}</p>}
        <dl className="space-y-1 text-sm">
            <div className="flex justify-between gap-3"><dt>Daily rate</dt><dd>{formatINR(item.dailyRate)}</dd></div>
            {item.rentalCharge != null && <div className="flex justify-between gap-3"><dt>{item.days} {item.days === 1 ? t("day") : t("days")} incl. renter fee</dt><dd>{formatINR(item.rentalCharge)}</dd></div>}
            {item.deposit != null && <div className="flex justify-between gap-3"><dt>Refundable deposit</dt><dd>{formatINR(item.deposit)}</dd></div>}
            {item.payable != null && <div className="flex justify-between gap-3 border-t pt-2 font-semibold"><dt>{t("Total payable")}</dt><dd>{formatINR(item.payable)}</dd></div>}
        </dl>
        {item.payable != null && item.budget != null && <p className="text-xs text-surface-700">
            {item.payable <= item.budget ? 'Within budget, including deposit'
                : item.rentalCharge <= item.budget ? 'Within budget before deposit' : 'Above budget'}
        </p>}
        {item.pickup && <p className="flex items-center gap-2 text-sm"><CalendarDays className="size-4 shrink-0" aria-hidden="true" />{formatRentalDate(item.pickup)} – {formatRentalDate(item.returnDate)}</p>}
        {item.availability && <p className={'text-sm font-semibold ' + (available ? 'text-emerald-800' : 'text-surface-700')}>{item.availability}</p>}
        {item.features?.length > 0 && <p className="text-sm text-surface-700">{item.features.join(' · ')}</p>}
    </article>;
}

function Reply({ response, asked }) {
    const fields = summaryFields.filter(([key]) => response.data?.[key] != null);
    return <section className="space-y-4 rounded-2xl border border-surface-200 bg-white p-4 sm:p-6" aria-label="Latest assistant reply">
        <p className="break-words text-sm text-surface-700">{asked}</p>
        <h2 className="text-lg font-bold">{response.answer}</h2>
        {response.guidance && <p>{response.guidance}</p>}
        {fields.length > 0 && <dl className="grid gap-3 rounded-xl bg-surface-50 p-4 sm:grid-cols-2">
            {fields.map(([key, label, format = describeStatus]) => <div className="min-w-0" key={key}>
                <dt className="text-sm text-surface-700">{label}</dt><dd className="break-words font-semibold">{format(response.data[key])}</dd>
            </div>)}
        </dl>}
        {response.timeline?.length > 0 && <ol aria-label="Booking timeline" className="space-y-1 border-l-2 border-surface-200 pl-3 text-sm">
            {response.timeline.map((entry, index) => <li key={index}>{formatRentalDate(entry.timestamp)} · {describeStatus(entry.status)}</li>)}
        </ol>}
        {response.listings?.length > 0 && <div className="grid gap-3 sm:grid-cols-2">
            {response.listings.map(item => <ListingResult key={item.link} item={item} />)}
        </div>}
        {response.links?.length > 0 && <div className="flex flex-wrap gap-4">
            {response.links.map(link => <Link className="font-semibold underline" to={link.to} key={link.to}>{link.label}</Link>)}
        </div>}
    </section>;
}

function AssistantComposer({ listingId, bookingId, contextTitle }) {
    const [question, setQuestion] = useState('');
    const [reply, setReply] = useState(null);
    const [failure, setFailure] = useState(null);
    const [busy, setBusy] = useState(false);
    const pending = useRef(null);
    const composer = useRef(null);
    useEffect(() => () => pending.current?.abort(), []);

    async function ask(value) {
        const text = value.trim();
        if (!text || pending.current) return;
        const controller = new AbortController();
        pending.current = controller;
        setBusy(true);
        setFailure(null);
        try {
            const { data } = await assistantAPI.ask({ question: text, listingId, bookingId }, controller.signal);
            if (!controller.signal.aborted) setReply({ response: data, asked: text });
        } catch (error) {
            if (!controller.signal.aborted) {
                const limited = error.response?.status === 429;
                setFailure({ question: text, message: limited ? 'Too many questions. Wait a moment and try again.'
                    : typeof error.response?.data?.message === 'string' ? error.response.data.message : 'The assistant is temporarily unavailable.' });
            }
        } finally {
            if (pending.current === controller) pending.current = null;
            if (!controller.signal.aborted) setBusy(false);
        }
    }

    return <>
        <form onSubmit={event => { event.preventDefault(); ask(question); }} className="space-y-3 rounded-2xl border border-surface-200 bg-white p-4 sm:p-6">
            {(listingId || bookingId) && <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-primary-50 p-3 text-sm">
                <p>{[listingId && 'Listing', bookingId && 'Booking'].filter(Boolean).join(' and ')} context{contextTitle ? ' · ' + contextTitle : ' attached'}</p>
                <Link to="/assistant" className="font-semibold underline">Clear context</Link>
            </div>}
            <div className="flex flex-wrap gap-2" aria-label="Example questions">
                {prompts.map(([label, prompt]) => <button key={label} type="button" className="rounded-full border border-surface-200 px-3 py-2 text-sm hover:bg-primary-50"
                    onClick={() => { setQuestion(prompt); composer.current?.focus(); }}>{label}</button>)}
            </div>
            <label className="block font-semibold" htmlFor="rental-question">Your rental question</label>
            <textarea ref={composer} id="rental-question" rows={3} className="w-full rounded-xl border border-surface-300 p-3" value={question} required maxLength={900}
                onChange={event => setQuestion(event.target.value)} placeholder="Find me a laptop for 5 days under ₹3,000." />
            <button className="btn-primary rounded-xl px-4 py-2" disabled={busy || !question.trim()}>Ask assistant</button>
        </form>
        <p role="status" className="text-sm text-surface-700">{busy ? 'Checking marketplace data…' : reply ? 'Assistant reply ready.' : ''}</p>
        {failure && <div className="flex flex-wrap items-center gap-3 rounded-xl bg-amber-50 p-4 text-amber-900">
            <p role="alert">{failure.message}</p>
            <button type="button" className="font-semibold underline" onClick={() => ask(failure.question)} disabled={busy}>Retry question</button>
        </div>}
        {reply && <Reply {...reply} />}
    </>;
}

export default function AssistantPage() {
    const { t } = useLanguage();
    const [params] = useSearchParams();
    const { state } = useLocation();
    const listingId = params.get('listing') || undefined;
    const bookingId = params.get('booking') || undefined;
    return <main className="mx-auto max-w-4xl space-y-4 px-4 py-8">
        <header className="flex items-center gap-3">
            <MessageSquare className="size-7 text-primary-600" aria-hidden="true" />
            <h1 className="font-display text-3xl font-bold">{t("Rental assistant")}</h1>
        </header>
        <AssistantComposer key={JSON.stringify([listingId, bookingId])} listingId={listingId} bookingId={bookingId} contextTitle={state?.contextTitle} />
    </main>;
}
