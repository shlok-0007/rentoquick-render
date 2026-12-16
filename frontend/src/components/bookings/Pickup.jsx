import { useLanguage } from '../../context/LanguageContext';
import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import api from '../../api';
import Panel from '../ui/Panel';

export default function Pickup({ booking, isOwner, onUpdate }) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const confirmed = booking.handoverConfirmedAt || booking.timeline?.some(event => event.status === 'handover_confirmed');
    if (confirmed) return <p className="font-semibold">{t("Pickup confirmed")}</p>;
    if (booking.extensionOf || booking.paymentStatus !== 'paid' || !['confirmed', 'active'].includes(booking.status)) return null;

    return <Panel title={'Pickup · ' + booking.listing?.title} open={open} onOpenChange={setOpen}
        trigger={<button className="btn-primary">{isOwner ? t("Show pickup code") : t("Confirm pickup")}</button>}>
        <PickupForm bookingId={booking._id} owner={isOwner} done={() => { setOpen(false); onUpdate(); }} />
    </Panel>;
}

function PickupForm({ bookingId, owner, done }) {
    const { t } = useLanguage();
    const [code, setCode] = useState('');
    const [expiry, setExpiry] = useState('');
    const [error, setError] = useState('');
    const [busy, setBusy] = useState(false);

    async function submit(event) {
        event.preventDefault();
        setBusy(true);
        setError('');
        try {
            if (owner) {
                const { data } = await api.post('/handover/generate-qr', { bookingId });
                setCode(data.qrPayload);
                setExpiry(new Date(data.expiresAt).toLocaleTimeString());
            } else {
                await api.post('/handover/verify-qr', { bookingId, qrToken: code.trim() });
                done();
            }
        } catch (err) {
            setError(err.response?.data?.message || 'Could not reach the server. Check the booking before retrying.');
        } finally {
            setBusy(false);
        }
    }

    async function scan(event) {
        const file = event.target.files?.[0];
        if (!file) return;
        event.target.value = '';
        setBusy(true);
        setError('');
        setCode('');
        let bitmap;
        try {
            bitmap = await createImageBitmap(file);
            const [result] = await new window.BarcodeDetector({ formats: ['qr_code'] }).detect(bitmap);
            if (!result?.rawValue) throw new Error();
            setCode(result.rawValue);
        } catch {
            setError('Unable to read this photo. Try again or paste the pickup code.');
        } finally {
            bitmap?.close();
            setBusy(false);
        }
    }

    return <form onSubmit={submit} className="space-y-4">
        {owner ? <>
            <p>Show this private code to the renter only when handing over the item.</p>
            {code && <>
                <QRCodeSVG value={code} size={320} marginSize={4} className="mx-auto max-w-full h-auto" title="Private pickup QR code" />
                <p role="status">Expires at {expiry} local time</p>
                <label>Copy pickup code<textarea readOnly value={code} className="block w-full" onFocus={e => e.target.select()} /></label>
            </>}
        </> : <>
            <p>Only confirm once you have inspected and received this item. Use the code from the owner.</p>
            {window.BarcodeDetector && <label className="block">Read QR from camera or photo
                <input className="block w-full" type="file" accept="image/*" disabled={busy} onChange={scan} />
            </label>}
            <label className="block">{t("Pickup code")}
                <textarea className="input-dark w-full p-3" required value={code} autoComplete="off" spellCheck={false}
                    onChange={e => setCode(e.target.value)} />
            </label>
        </>}
        {error && <p role="alert">{error}</p>}
        <button className="btn-primary" disabled={busy || (!owner && !code.trim())}>
            {busy ? t("Please wait…") : owner ? (code ? 'Generate fresh code' : t("Generate pickup code")) : t("I received this item")}
        </button>
    </form>;
}
