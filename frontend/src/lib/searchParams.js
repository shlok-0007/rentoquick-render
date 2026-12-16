const fields = ['search', 'category', 'city', 'minPrice', 'maxPrice', 'condition', 'startDate', 'endDate'];

export function readFilters(params) {
    const filters = Object.fromEntries(fields.map(key => [key, params.get(key) || '']));
    filters.sort = params.get('sort') || '-createdAt';
    filters.page = Math.max(1, Number.parseInt(params.get('page'), 10) || 1);
    return filters;
}

export function filterError(filters) {
    const { minPrice, maxPrice, startDate, endDate } = filters;
    if ([minPrice, maxPrice].some(value => value && (!Number.isFinite(Number(value)) || Number(value) < 0))) {
        return 'Enter a non-negative daily rate.';
    }
    if (minPrice && maxPrice && Number(minPrice) > Number(maxPrice)) return 'Maximum price must be at least the minimum.';
    if (startDate && endDate && startDate >= endDate) return 'Choose a return date after pickup.';
    if (Boolean(startDate) !== Boolean(endDate)) return 'Select both dates or clear the date range.';
    return '';
}

export function filterQuery(params, values, page = 1) {
    const query = new URLSearchParams(params);
    for (const key of [...fields, 'sort']) {
        if (values[key]) query.set(key, values[key]);
        else query.delete(key);
    }
    query.set('page', String(page));
    return query;
}
