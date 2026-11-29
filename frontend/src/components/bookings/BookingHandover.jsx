import { useEffect, useState } from 'react';
import { Camera, CheckCircle2, Maximize2 } from 'lucide-react';
import { bookingsAPI } from '../../api';
import ImageLightbox from '../common/ImageLightbox';

const stages = ['pickup', 'return'];
const stageName = { pickup: 'Pickup', return: 'Return' };
const findingName = {
    possible_damage: 'Possible new damage', possible_new_damage: 'Possible new damage',
    possible_missing_parts: 'Possible missing parts', possible_missing_part: 'Possible missing parts',
    insufficient_evidence: 'Insufficient evidence', observed: 'Observation', pre_existing: 'Pre-existing condition',
};
const photoAnchor = (bookingId, stage, number) => bookingId + '-' + stage + '-' + number;

function EvidenceGallery({ bookingId, report }) {
    const [loaded, setLoaded] = useState({});
    const [selected, setSelected] = useState(null);
    const [attempt, retry] = useState(0);
    const count = report.photos.length;
    useEffect(() => {
        if (!bookingId) return;
        const controller = new AbortController();
        const urls = [];
        for (let index = 0; index < count; index++) {
            bookingsAPI.conditionPhoto(bookingId, report._id, index, controller.signal).then(({ data }) => {
                if (controller.signal.aborted) return;
                const url = URL.createObjectURL(data);
                urls.push(url);
                setLoaded(previous => ({ ...previous, [index]: { url, attempt } }));
            }).catch(error => {
                if (controller.signal.aborted) return;
                const status = error.response?.status;
                setLoaded(previous => ({ ...previous, [index]: { error: status === 403 ? 'Access denied' : 'Photo unavailable', attempt } }));
            });
        }
        return () => {
            controller.abort();
            urls.forEach(URL.revokeObjectURL);
        };
    }, [bookingId, report._id, count, attempt]);
    const photos = report.photos.map((_, index) => ({
        ...(loaded[index]?.attempt === attempt ? loaded[index] : {}),
        index, alt: stageName[report.stage] + ' photo ' + (index + 1),
    }));
    const available = photos.filter(photo => photo.url);
    const index = available.findIndex(photo => photo.index === selected);
    return <>
        <ul className="grid grid-cols-2 gap-2 sm:grid-cols-3">
            {photos.map(photo => <li key={photo.index} className="scroll-mt-24" id={photoAnchor(bookingId, report.stage, photo.index + 1)}>
                {photo.url ? <button className="group relative block w-full overflow-hidden rounded-lg border border-surface-200" type="button"
                    onClick={() => setSelected(photo.index)} aria-label={'View ' + photo.alt.toLowerCase()}>
                    <img src={photo.url} alt={photo.alt} className="aspect-square w-full object-cover" />
                    <Maximize2 className="absolute bottom-2 right-2 size-6 rounded bg-black/60 p-1 text-white" aria-hidden="true" />
                </button> : <div className="flex aspect-square items-center justify-center rounded-lg bg-surface-100 p-1 text-center text-xs text-surface-700">
                    {photo.error || 'Loading…'}
                </div>}
                <p className="mt-1 text-xs text-surface-700">Photo {photo.index + 1}</p>
            </li>)}
        </ul>
        {photos.some(photo => photo.error === 'Photo unavailable') && <button type="button" className="text-sm underline" onClick={() => retry(value => value + 1)}>Reload photos</button>}
        {index >= 0 && <ImageLightbox images={available} index={index} onClose={() => setSelected(null)}
            onIndex={next => setSelected(available[next].index)} />}
    </>;
}

export function ConditionPhotos({ bookingId, reports = [], userId, onAcknowledge, onAnalyze, busy = false }) {
    if (!reports.length) return <p className="text-sm text-surface-600">No condition photos have been saved.</p>;
    return <div className="grid gap-4 md:grid-cols-2">
        {stages.map(stage => {
            const report = reports.find(entry => entry.stage === stage);
            const status = report?.analysis?.status;
            const findings = report?.analysis?.findings || [];
            return <section key={stage} className="min-w-0 space-y-3 rounded-xl border border-surface-200 bg-white p-4">
                <h4 className="font-bold">{stageName[stage]} photos</h4>
                {!report ? <p className="text-sm text-surface-600">No {stage} photos submitted.</p> : <>
                    <p className="text-sm text-surface-700">Saved {new Date(report.createdAt).toLocaleString()}</p>
                    <EvidenceGallery key={bookingId + report._id} bookingId={bookingId} report={report} />
                    <div className="space-y-2 border-t border-surface-200 pt-3 text-sm">
                        <h5 className="font-semibold">AI observations</h5>
                        {status === 'ready' ? <>
                            <p className="text-surface-700">These observations support human review.</p>
                            {findings.length > 0 ? <ul className="space-y-2">
                                {findings.map((finding, index) => <li className="rounded-lg bg-surface-50 p-2" key={index}>
                                    <p><strong>{findingName[finding.kind] || 'Observation'}</strong> · {finding.detail}</p>
                                    <div className="flex flex-wrap gap-x-3">
                                        {stages.map(side => finding[side + 'Photo'] && <a className="underline" key={side}
                                            href={'#' + photoAnchor(bookingId, side, finding[side + 'Photo'])}>{stageName[side]} photo {finding[side + 'Photo']}</a>)}
                                    </div>
                                </li>)}
                            </ul> : <p>No supported observations were returned.</p>}
                        </> : <p role="status">{status === 'failed' ? 'AI inspection unavailable. Your photos are saved.'
                            : status === 'running' ? 'AI inspection in progress.' : 'AI inspection pending.'}</p>}
                        {onAnalyze && status !== 'ready' && <button type="button" disabled={busy}
                            className="text-sm font-semibold underline disabled:opacity-50"
                            onClick={() => onAnalyze(report._id)}>{status === 'running' ? 'Check inspection again' : 'Retry inspection'}</button>}
                    </div>
                    <div className="border-t border-surface-200 pt-3 text-sm">
                        {report.acknowledgedAt ? <p className="flex items-center gap-2"><CheckCircle2 className="size-4 text-emerald-700" aria-hidden="true" />
                            Acknowledged {new Date(report.acknowledgedAt).toLocaleString()}</p>
                            : onAcknowledge && String(report.submittedBy?._id || report.submittedBy) !== String(userId)
                                ? <button type="button" disabled={busy} className="font-semibold underline disabled:opacity-50" onClick={() => onAcknowledge(report._id)}>Acknowledge photos</button>
                                : <p>Awaiting acknowledgement</p>}
                    </div>
                </>}
            </section>;
        })}
    </div>;
}

function LocalPreview({ file }) {
    const [preview, setPreview] = useState(null);
    useEffect(() => {
        const reader = new FileReader();
        reader.onload = () => setPreview({ file, url: reader.result });
        reader.readAsDataURL(file);
        return () => reader.abort();
    }, [file]);
    return preview?.file === file ? <img src={preview.url} alt={file.name} className="aspect-square w-full rounded-lg object-cover" /> : null;
}

function EvidenceUpload({ stage, bookingId, busy, onSaved, onSaving }) {
    const [files, setFiles] = useState([]);
    const [progress, setProgress] = useState(null);
    const [error, setError] = useState('');
    const [saving, setSaving] = useState(false);

    function choose(event) {
        const next = Array.from(event.target.files);
        event.target.value = '';
        if (!next.length) return;
        if (next.length > 3 || next.some(file => !['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 2 * 1024 * 1024)) {
            setError('Choose up to 3 JPEG, PNG, or WebP photos, up to 2 MB each.');
            return;
        }
        setError('');
        setFiles(next);
    }

    async function submit(event) {
        event.preventDefault();
        if (saving || !files.length) return;
        setSaving(true);
        onSaving(true);
        setError('');
        setProgress(null);
        const form = new FormData();
        form.set('stage', stage);
        files.forEach(file => form.append('images', file));
        try {
            const { data } = await bookingsAPI.addConditionReport(bookingId, form, ({ loaded, total }) => {
                if (total) setProgress(Math.min(100, Math.round(loaded / total * 100)));
            });
            onSaved(data.conditionReports);
        } catch (err) {
            setError(err.response?.data?.message || 'Upload failed. Your selection is ready to retry.');
        } finally {
            onSaving(false);
            setSaving(false);
            setProgress(null);
        }
    }

    return <form className="space-y-3 rounded-xl border border-surface-200 p-4" onSubmit={submit} aria-busy={saving}>
        <h4 className="flex items-center gap-2 font-semibold"><Camera className="size-4" aria-hidden="true" />Add {stage} photos</h4>
        <label className="block text-sm font-medium">{files.length ? 'Replace selected photos' : 'Choose photos'}
            <input type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={saving || busy} onChange={choose}
                className="mt-2 block max-w-full text-sm" aria-describedby={bookingId + '-' + stage + '-rules'} />
        </label>
        <p className="text-xs text-surface-700" id={bookingId + '-' + stage + '-rules'}>Up to 3 photos, 2 MB each. Use matching angles for pickup and return.</p>
        {files.length > 0 && <ul className="grid max-w-xs grid-cols-3 gap-2">
            {files.map((file, index) => <li key={file.name + '-' + index}>
                <LocalPreview file={file} />
                <button type="button" disabled={saving || busy} aria-label={'Remove ' + file.name} className="text-xs underline"
                    onClick={() => setFiles(current => current.filter((_, i) => i !== index))}>Remove</button>
            </li>)}
        </ul>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {saving && <div role="status" className="text-sm">
            {progress == null ? 'Uploading photos…' : progress < 100 ? 'Uploading photos… ' + progress + '%' : 'Saving photos…'}
            {progress != null && <progress aria-label="Photo upload progress" max="100" value={progress} className="ml-2" />}
        </div>}
        <button type="submit" disabled={!files.length || saving || busy} className="btn-primary rounded-lg px-3 py-2 text-sm disabled:opacity-50">
            {saving ? 'Saving…' : 'Save condition photos'}
        </button>
    </form>;
}

export default function BookingHandover({ booking, userId, onUpdate }) {
    const [busy, setBusy] = useState(false);
    const [updated, setUpdated] = useState(null);
    const [error, setError] = useState('');
    const [notice, setNotice] = useState('');
    const [revision, refresh] = useState(0);
    const reports = updated || booking.conditionReports || [];
    const canUpdate = ['paid', 'partially_refunded'].includes(booking.paymentStatus);
    const poll = canUpdate && reports.some(report => !report.analysis || report.analysis.status === 'running');
    useEffect(() => {
        if (!poll) return;
        const controller = new AbortController();
        let attempts = 0;
        let timer;
        const check = async () => {
            try {
                const { data } = await bookingsAPI.condition(booking._id, controller.signal);
                if (!controller.signal.aborted) setUpdated(data.conditionReports);
            } catch { /* Keep saved evidence visible during a failed refresh. */ }
            if (!controller.signal.aborted && ++attempts < 20) timer = setTimeout(check, 4000);
        };
        timer = setTimeout(check, 2000);
        return () => { controller.abort(); clearTimeout(timer); };
    }, [booking._id, poll, revision]);
    const allowed = [
        ...(['confirmed', 'approved', 'active'].includes(booking.status) ? ['pickup'] : []),
        ...(['active', 'completed', 'disputed'].includes(booking.status) ? ['return'] : []),
    ].filter(stage => canUpdate && !reports.some(report => report.stage === stage));

    async function run(action) {
        if (busy) return;
        setBusy(true);
        setError('');
        try {
            await action();
            onUpdate?.();
        } catch (err) {
            setError(err.response?.data?.message || 'Could not update the condition record.');
        } finally { setBusy(false); }
    }

    return <section className="space-y-3 rounded-2xl bg-surface-50 p-4" aria-label="Item condition at handover">
        <h3 className="font-bold">Item condition</h3>
        {notice && <p role="status" className="text-sm">{notice}</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        <ConditionPhotos bookingId={booking._id} reports={reports} userId={userId} busy={busy}
            onAnalyze={canUpdate ? id => run(async () => {
                await bookingsAPI.analyzeCondition(booking._id, id);
                setUpdated(reports.map(report => report._id === id ? { ...report, analysis: { status: 'running' } } : report));
                refresh(value => value + 1);
            }) : undefined}
            onAcknowledge={canUpdate ? id => run(async () => {
                const { data } = await bookingsAPI.acknowledgeCondition(booking._id, id);
                setUpdated(data.conditionReports);
                setNotice('Photos acknowledged.');
            }) : undefined} />
        {allowed.map(stage => <EvidenceUpload key={stage} stage={stage} bookingId={booking._id} busy={busy} onSaving={setBusy} onSaved={items => {
            setUpdated(items);
            setNotice(stageName[stage] + ' photos saved.');
            refresh(value => value + 1);
            onUpdate?.();
        }} />)}
    </section>;
}
