const currency = new Intl.NumberFormat('en-IN', {
    style: 'currency', currency: 'INR', minimumFractionDigits: 0, maximumFractionDigits: 2,
});
const percentage = new Intl.NumberFormat('en-IN', { style: 'percent', maximumFractionDigits: 2 });
const rentalDay = new Intl.DateTimeFormat('en-IN', {
    day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC',
});

export const formatINR = amount => Number.isFinite(amount) ? currency.format(amount) : 'Unavailable';
export const formatRate = rate => Number.isFinite(rate) ? percentage.format(rate) : 'Unavailable';
export function formatRentalDate(value) {
    if (!value) return 'Date unavailable';
    const date = new Date(value);
    return Number.isFinite(+date) ? rentalDay.format(date) : 'Date unavailable';
}
