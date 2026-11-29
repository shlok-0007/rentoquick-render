import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { assistantAPI } from '../api';

const money = value => '₹' + value.toLocaleString('en-IN');
const moneyFields = new Set(['completedNet', 'pendingEstimatedNet', 'deposit', 'totalPayable', 'suggestedDailyRate', 'averageBookedDailyRate', 'listedDailyRate']);
const label = key => key.replace(/([A-Z])/g, ' $1').replace(/^./, char => char.toUpperCase());

export default function AssistantPage() {
    const [params] = useSearchParams();
    const [question, setQuestion] = useState('');
    const [response, setResponse] = useState(null);
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);
    const listingId = params.get('listing') || undefined;
    const bookingId = params.get('booking') || undefined;

    async function ask(event) {
        event.preventDefault();
        setBusy(true);
        setError('');
        setResponse(null);
        try {
            const { data } = await assistantAPI.ask({ question, listingId, bookingId });
            setResponse(data);
        } catch (err) {
            setError(err.response?.data?.message || 'The rental assistant is temporarily unavailable.');
        } finally { setBusy(false); }
    }

    return <main className="mx-auto max-w-3xl space-y-5 px-4 py-10">
        <h1 className="font-display text-3xl font-bold">Rental assistant</h1>
        <form onSubmit={ask} className="space-y-3 rounded-xl border p-4">
            <label className="block font-semibold" htmlFor="rental-question">Your rental question</label>
            <textarea id="rental-question" className="w-full rounded-lg border p-2" value={question} required maxLength={900}
                onChange={event => setQuestion(event.target.value)} placeholder="Find me a laptop for 5 days under ₹3,000." />
            <button className="btn-primary rounded-lg px-4 py-2" disabled={busy || !question.trim()}>{busy ? 'Checking marketplace data…' : 'Ask assistant'}</button>
        </form>
        {error && <p role="alert">{error}</p>}
        {response && <section className="space-y-3" aria-live="polite">
            <h2 className="font-semibold">{response.answer}</h2>
            {response.guidance && <p>{response.guidance}</p>}
            {response.data && <dl className="space-y-1">
                {Object.entries(response.data).filter(([, value]) => value != null).map(([key, value]) => (
                    <div className="flex justify-between gap-3" key={key}><dt>{label(key)}</dt><dd>{
                        moneyFields.has(key) ? money(value) : ['pickup', 'returnDate'].includes(key) ? value.slice(0, 10) : value
                    }</dd></div>
                ))}
            </dl>}
            {response.timeline?.map((entry, index) => <p key={index}>{entry.timestamp?.slice(0, 10)} · {entry.status}</p>)}
            {response.listings?.map(item => <article key={item.link} className="rounded-xl border p-3">
                <Link className="font-semibold underline" to={item.link}>{item.title}</Link>
                {item.city && <p>{item.city}</p>}
                <p>{money(item.dailyRate)} per day</p>
                {item.days && item.rentalCharge != null && <p>{item.days} days · {money(item.rentalCharge)} including renter fee</p>}
                {item.deposit != null && <p>Refundable deposit {money(item.deposit)}</p>}
                {item.payable != null && <p>Total payable {money(item.payable)}{
                    item.budget != null && (item.payable <= item.budget ? ' · within budget including deposit' : ' · budget fits rental charge before deposit')
                }</p>}
                {item.pickup && <p>Pickup {item.pickup} · Return {item.returnDate}</p>}
                <p>{item.availability}</p>
                {item.features?.length > 0 && <p>{item.features.join(' · ')}</p>}
            </article>)}
            {response.links?.map(link => <Link className="mr-4 underline" to={link.to} key={link.to}>{link.label}</Link>)}
        </section>}
    </main>;
}
