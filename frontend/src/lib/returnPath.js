export function returnPath(value) {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return '/';
    try {
        const url = new URL(value, window.location.origin);
        if (url.origin !== window.location.origin || /^\/(login|register|verify-email)(\/|$)/.test(url.pathname)) return '/';
        return url.pathname + url.search;
    } catch {
        return '/';
    }
}
