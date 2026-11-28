import { useState } from 'react';
import toast from 'react-hot-toast';
import { bookingsAPI } from '../../api';

export function ConditionPhotos({ reports = [], userId, onAcknowledge }) {
    if (!reports.length) return null;
    return (
        <div className="grid gap-4 sm:grid-cols-2">
            {reports.map(report => (
                <section key={report._id} className="rounded-xl border p-3">
                    <h4 className="font-bold capitalize">{report.stage}</h4>
                    <p className="text-xs">{new Date(report.createdAt).toLocaleString()}</p>
                    <div className="flex gap-2 my-2">
                        {report.photos.map(photo => (
                            <a key={photo.url} href={photo.url} target="_blank" rel="noreferrer">
                                <img src={photo.url} alt={report.stage + ' condition photo'} className="size-16 rounded object-cover" />
                            </a>
                        ))}
                    </div>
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
    const reports = booking.conditionReports || [];
    const stages = [
        ...(['confirmed', 'approved', 'active'].includes(booking.status) ? ['pickup'] : []),
        ...(['active', 'completed', 'disputed'].includes(booking.status) ? ['return'] : []),
    ].filter(stage => !reports.some(report => report.stage === stage));
    const run = async (action) => {
        if (busy) return;
        setBusy(true);
        try {
            await action();
            onUpdate?.();
        } catch (err) {
            toast.error(err.response?.data?.message || 'Could not update the condition record');
        } finally {
            setBusy(false);
        }
    };

    return (
        <section className="mt-4 space-y-3" aria-label="Item condition at handover">
            <ConditionPhotos reports={reports} userId={userId}
                onAcknowledge={id => run(() => bookingsAPI.acknowledgeCondition(booking._id, id))} />
            {stages.map(stage => (
                <form key={stage} className="flex flex-wrap items-end gap-2" onSubmit={event => {
                    event.preventDefault();
                    const form = event.currentTarget;
                    const data = new FormData(form);
                    run(async () => {
                        await bookingsAPI.addConditionReport(booking._id, data);
                        form.reset();
                    });
                }}>
                    <input type="hidden" name="stage" value={stage} />
                    <label className="text-sm capitalize">{stage} photos
                        <input type="file" name="images" accept="image/*" multiple required className="block max-w-full" />
                    </label>
                    <button type="submit" disabled={busy} className="underline text-sm">Save condition photos</button>
                </form>
            ))}
        </section>
    );
}
