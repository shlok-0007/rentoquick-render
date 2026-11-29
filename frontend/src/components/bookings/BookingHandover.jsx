import { useEffect, useState } from 'react';
import toast from 'react-hot-toast';
import { bookingsAPI } from '../../api';

function EvidencePhoto({ bookingId, report, index }) {
    const [url, setUrl] = useState(null);
    useEffect(() => {
        if (!bookingId) return;
        let objectUrl;
        const controller = new AbortController();
        bookingsAPI.conditionPhoto(bookingId, report._id, index, controller.signal).then(({ data }) => {
            if (controller.signal.aborted) return;
            objectUrl = URL.createObjectURL(data);
            setUrl(objectUrl);
        }).catch(() => { if (!controller.signal.aborted) setUrl(''); });
        return () => {
            controller.abort();
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [bookingId, report._id, index]);
    if (!url) return <span className="text-xs">{url === '' ? 'Photo unavailable' : 'Loading photo…'}</span>;
    return <a href={url} id={bookingId + '-' + report.stage + '-' + (index + 1)} target="_blank" rel="noreferrer">
        <img src={url} alt={report.stage + ' photo ' + (index + 1)} className="size-16 rounded object-cover" />
    </a>;
}

export function ConditionPhotos({ bookingId, reports = [], userId, onAcknowledge, onAnalyze }) {
    if (!reports.length) return null;
    return (
        <div className="grid gap-4 sm:grid-cols-2">
            {reports.map(report => (
                <section key={report._id} className="rounded-xl border p-3">
                    <h4 className="font-bold capitalize">{report.stage}</h4>
                    <p className="text-xs">{new Date(report.createdAt).toLocaleString()}</p>
                    <div className="flex gap-2 my-2">
                        {report.photos.map((photo, index) => <EvidencePhoto key={photo._id || index} bookingId={bookingId} report={report} index={index} />)}
                    </div>
                    {report.analysis?.status === 'ready' ? <div className="my-2 text-sm">
                        <h5 className="font-semibold">AI condition report</h5>
                        <p>Visual observations for human review.</p>
                        {report.analysis.findings?.length ? <ul className="space-y-1">
                            {report.analysis.findings.map((finding, index) => <li key={index}>
                                <strong>{finding.kind.replaceAll('_', ' ')}</strong> · {finding.detail}
                                {['pickup', 'return'].map(stage => finding[stage + 'Photo'] && <a className="ml-2 underline" key={stage}
                                    href={'#' + bookingId + '-' + stage + '-' + finding[stage + 'Photo']}>{stage} photo {finding[stage + 'Photo']}</a>)}
                            </li>)}
                        </ul> : <p>No supported observations were returned.</p>}
                    </div> : <p className="text-sm">{
                        report.analysis?.status === 'failed' ? 'AI inspection unavailable. Photos are saved.'
                            : report.analysis?.status === 'running' ? 'AI inspection in progress' : 'AI inspection pending'
                    }</p>}
                    {onAnalyze && report.analysis?.status !== 'ready' && <button type="button" className="mr-3 text-sm underline"
                        onClick={() => onAnalyze(report._id)}>Retry inspection</button>}
                    {report.acknowledgedAt
                        ? <p className="text-sm">Acknowledged</p>
                        : onAcknowledge && report.submittedBy !== userId
                            ? <button type="button" className="underline text-sm" onClick={() => onAcknowledge(report._id)}>Acknowledge photos</button>
                            : <p className="text-sm">Awaiting acknowledgement</p>}
                </section>
            ))}
        </div>
    );
}

export default function BookingHandover({ booking, userId, onUpdate }) {
    const [busy, setBusy] = useState(false);
    const [updated, setUpdated] = useState(null);
    const reports = updated || booking.conditionReports || [];
    const poll = ['paid', 'partially_refunded'].includes(booking.paymentStatus)
        && Boolean(reports.some(report => !report.analysis || report.analysis.status === 'running'));
    useEffect(() => {
        if (!poll) return;
        const controller = new AbortController();
        let attempts = 0;
        let timer;
        const refresh = async () => {
            try {
                const { data } = await bookingsAPI.condition(booking._id, controller.signal);
                if (!controller.signal.aborted) setUpdated(data.conditionReports);
            } catch { /* evidence stays visible */ }
            if (!controller.signal.aborted && ++attempts < 20) timer = setTimeout(refresh, 4000);
        };
        timer = setTimeout(refresh, 2000);
        return () => { controller.abort(); clearTimeout(timer); };
    }, [booking._id, poll]);
    const stages = [
        ...(['confirmed', 'approved', 'active'].includes(booking.status) ? ['pickup'] : []),
        ...(['active', 'completed', 'disputed'].includes(booking.status) ? ['return'] : []),
    ].filter(stage => ['paid', 'partially_refunded'].includes(booking.paymentStatus) && !reports.some(report => report.stage === stage));
    const run = async (action) => {
        if (busy) return;
        setBusy(true);
        try {
            const response = await action();
            if (response?.data?.conditionReports) setUpdated(response.data.conditionReports);
            onUpdate?.();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not update the condition record');
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="mt-4 space-y-3" aria-label="Item condition at handover">
            <ConditionPhotos bookingId={booking._id} reports={reports} userId={userId}
                onAnalyze={['paid', 'partially_refunded'].includes(booking.paymentStatus) ? id => run(async () => {
                    await bookingsAPI.analyzeCondition(booking._id, id);
                    setUpdated(reports.map(report => report._id === id ? { ...report, analysis: { status: 'running' } } : report));
                }) : undefined}
                onAcknowledge={['paid', 'partially_refunded'].includes(booking.paymentStatus)
                    ? id => run(() => bookingsAPI.acknowledgeCondition(booking._id, id)) : undefined} />
            {stages.map(stage => (
                <form key={stage} className="flex flex-wrap items-end gap-2" onSubmit={event => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const data = new FormData(form);
                    run(async () => {
                        const response = await bookingsAPI.addConditionReport(booking._id, data);
                        form.reset();
                        return response;
                    });
                }}>
                    <input type="hidden" name="stage" value={stage} />
                    <label className="text-sm capitalize">{stage} photos (up to 3, 2 MB each)
                        <input type="file" name="images" accept="image/*" multiple required className="block max-w-full" />
                    </label>
                    <button type="submit" disabled={busy} className="underline text-sm">Save condition photos</button>
                </form>
            ))}
        </section>
    );
}
