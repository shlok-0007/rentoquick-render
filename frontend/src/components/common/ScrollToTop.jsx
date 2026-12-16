import { useLayoutEffect, useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';

const positions = new Map();

export default function ScrollToTop() {
    const { key, pathname, hash } = useLocation();
    const type = useNavigationType();
    const previous = useRef(pathname);

    useLayoutEffect(() => {
        const old = history.scrollRestoration;
        history.scrollRestoration = 'manual';
        const saved = type === 'POP' && positions.get(key);
        const shouldReset = previous.current !== pathname;
        previous.current = pathname;
        const start = performance.now();
        let frame;
        function restore() {
            const anchor = hash && document.getElementById(hash.slice(1));
            const card = saved?.id && document.getElementById(saved.id);
            if (anchor) anchor.scrollIntoView();
            else if (saved) {
                window.scrollTo(0, saved.y);
                card?.focus({ preventScroll: true });
            } else if (shouldReset) window.scrollTo(0, 0);

            if (((hash && !anchor) || (saved && (window.scrollY < saved.y || (saved.id && !card))))
                && performance.now() - start < 2500) frame = requestAnimationFrame(restore);
        }
        restore();
        function cancel() { cancelAnimationFrame(frame); }
        function remember() {
            positions.set(key, { y: window.scrollY, id: document.activeElement?.closest('.catalog-card a')?.id });
            if (positions.size > 60) positions.delete(positions.keys().next().value);
        }
        const events = ['wheel', 'touchstart', 'keydown', 'pointerdown'];
        events.forEach(event => window.addEventListener(event, cancel));
        window.addEventListener('scroll', remember);
        document.addEventListener('click', remember, true);
        return () => {
            cancel();
            window.removeEventListener('scroll', remember);
            document.removeEventListener('click', remember, true);
            events.forEach(event => window.removeEventListener(event, cancel));
            history.scrollRestoration = old;
        };
    }, [key, pathname, hash, type]);
    return null;
}
