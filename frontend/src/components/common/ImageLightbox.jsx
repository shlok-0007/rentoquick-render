import ListingImage from './ListingImage';
import { useEffect, useCallback, useRef, useState } from 'react';
import { X, ChevronLeft, ChevronRight, ZoomIn } from 'lucide-react';

/**
 * ImageLightbox
 *
 * A lightweight, dependency-free fullscreen image viewer.
 * Renders a fixed overlay with the current image, prev/next
 * navigation, keyboard support (Esc / ← / →), and a click-outside
 * to close behaviour.
 *
 * Props:
 *   images    — Array<{ url: string, alt?: string }>
 *   index     — currently visible image index
 *   onClose   — () => void
 *   onIndex   — (newIndex: number) => void
 */
export default function ImageLightbox({ images, index, onClose, onIndex }) {
    const [zoom, setZoom] = useState(false);
    const closeButton = useRef(null);
    const dialog = useRef(null);
    useEffect(() => {
        const previousFocus = document.activeElement;
        closeButton.current?.focus();
        return () => previousFocus?.focus();
    }, []);
    const total = images?.length || 0;
    const current = images?.[index];

    const goPrev = useCallback(() => {
        if (total <= 1) return;
        setZoom(false);
        onIndex((index - 1 + total) % total);
    }, [index, total, onIndex]);

    const goNext = useCallback(() => {
        if (total <= 1) return;
        setZoom(false);
        onIndex((index + 1) % total);
    }, [index, total, onIndex]);

    // Keyboard navigation
    useEffect(() => {
        const handler = (e) => {
            if (e.key === 'Tab') {
                const controls = dialog.current?.querySelectorAll('button');
                const first = controls?.[0];
                const last = controls?.[controls.length - 1];
                if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); }
                if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); }
            } else if (e.key === 'Escape') onClose();
            else if (e.key === 'ArrowLeft') goPrev();
            else if (e.key === 'ArrowRight') goNext();
        };
        window.addEventListener('keydown', handler);

        // Lock body scroll while lightbox is open
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';

        return () => {
            window.removeEventListener('keydown', handler);
            document.body.style.overflow = prevOverflow;
        };
    }, [onClose, goPrev, goNext]);

    if (!current) return null;

    return (
        <div
            role="dialog" aria-modal="true" aria-label="Image viewer" ref={dialog}
            className="fixed inset-0 z-[100] flex items-center justify-center bg-black/90 backdrop-blur-sm animate-[fadeIn_0.2s_ease-out]"
            onClick={onClose}
        >
            {/* Close button */}
            <button
                onClick={(e) => { e.stopPropagation(); onClose(); }}
                className="absolute top-5 right-5 w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors z-10"
                ref={closeButton}
                aria-label="Close image viewer"
            >
                <X className="w-6 h-6" />
            </button>

            {/* Counter */}
            {total > 1 && (
                <div className="absolute top-6 left-1/2 -translate-x-1/2 px-4 py-1.5 rounded-full bg-white/10 text-white text-sm font-bold tracking-wider">
                    {index + 1} / {total}
                </div>
            )}

            {/* Prev */}
            {total > 1 && (
                <button
                    onClick={(e) => { e.stopPropagation(); goPrev(); }}
                    className="absolute left-4 md:left-8 w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors z-10"
                    aria-label="Previous image"
                >
                    <ChevronLeft className="w-7 h-7" />
                </button>
            )}

            {/* Image */}
            <div
                className="max-w-[92vw] max-h-[78vh] overflow-auto"
                onClick={(e) => e.stopPropagation()}
            >
                <ListingImage
                    src={current.url}
                    alt={current.alt || 'Product image'}
                    className={zoom ? "max-w-none w-[165vw] cursor-zoom-out" : "max-w-full max-h-[78vh] object-contain cursor-zoom-in"} onClick={() => setZoom(!zoom)}
                />
            </div>

            {/* Next */}
            {total > 1 && (
                <button
                    onClick={(e) => { e.stopPropagation(); goNext(); }}
                    className="absolute right-4 md:right-8 w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition-colors z-10"
                    aria-label="Next image"
                >
                    <ChevronRight className="w-7 h-7" />
                </button>
            )}

            {/* Hint */}
            <button className="absolute bottom-4 flex items-center gap-2 rounded-full bg-black text-white px-5 py-3"
                aria-pressed={zoom} onClick={event => { event.stopPropagation(); setZoom(!zoom); }}>
                <ZoomIn size={18} />{zoom ? 'Reset zoom' : 'Zoom in'}
            </button>
        </div>
    );
}
