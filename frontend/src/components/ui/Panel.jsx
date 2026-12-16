import { useLanguage } from '../../context/LanguageContext';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';

export default function Panel({ title, trigger, children, open, onOpenChange, className = '' }) {
    const { t } = useLanguage();
    return (
        <Dialog.Root open={open} onOpenChange={onOpenChange}>
            <Dialog.Trigger asChild>{trigger}</Dialog.Trigger>
            <Dialog.Portal>
                <Dialog.Overlay className="scrim" />
                <Dialog.Content aria-describedby={undefined} className={'panel ' + className}>
                    <header className="flex gap-3 items-center justify-between mb-4">
                        <Dialog.Title>{title}</Dialog.Title>
                        <Dialog.Close className="icon-action shrink-0" aria-label={t("Close")}><X size={20} /></Dialog.Close>
                    </header>
                    {children}
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog.Root>
    );
}
