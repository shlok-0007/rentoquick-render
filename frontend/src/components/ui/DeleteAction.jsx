import { useLanguage } from '../../context/LanguageContext';
import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import Panel from './Panel';

export default function DeleteAction({ name, onDelete }) {
    const { t } = useLanguage();
    const [open, setOpen] = useState(false);
    const [busy, setBusy] = useState(false);
    const [failed, setFailed] = useState(false);

    async function remove() {
        setBusy(true);
        try {
            await onDelete();
            setOpen(false);
        } catch {
            setFailed(true);
        } finally {
            setBusy(false);
        }
    }

    return (
        <Panel title={'Delete ' + name + '?'} open={open}
            onOpenChange={value => { if (!busy) { setOpen(value); setFailed(false); } }}
            trigger={<button className="icon-action text-red-600" aria-label={'Delete ' + name}><Trash2 size={18} /></button>}>
            <p>This removes the saved record permanently.</p>
            {failed && <p role="alert">Deletion failed. Please try again.</p>}
            <div className="panel-actions">
                <button disabled={busy} onClick={() => setOpen(false)}>{t("Cancel")}</button>
                <button className="bg-red-700 text-white" disabled={busy} onClick={remove}>{busy ? 'Deleting…' : t("Delete")}</button>
            </div>
        </Panel>
    );
}
