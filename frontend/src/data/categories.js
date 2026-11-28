// Single source of truth for listing categories across the app.
// The backend also reads this catalog.
// Each category has a color used for colored dropdowns, badges, and chips.

export { CATEGORIES };
import CATEGORIES from './categories.json';

// Plain string list (for zod enums + backend parity)
export const CATEGORY_NAMES = CATEGORIES.map(c => c.name);

// Condition options with colors
export const CONDITIONS = [
    { name: 'New', color: '#16a34a', bg: 'bg-emerald-500/15', text: 'text-emerald-700', border: 'border-emerald-500/30' },
    { name: 'Like New', color: '#0d9488', bg: 'bg-teal-500/15', text: 'text-teal-700', border: 'border-teal-500/30' },
    { name: 'Good', color: '#d97706', bg: 'bg-amber-500/15', text: 'text-amber-700', border: 'border-amber-500/30' },
    { name: 'Fair', color: '#ea580c', bg: 'bg-orange-500/15', text: 'text-orange-700', border: 'border-orange-500/30' },
    { name: 'Poor', color: '#dc2626', bg: 'bg-red-500/15', text: 'text-red-700', border: 'border-red-500/30' },
];

export const CONDITION_NAMES = CONDITIONS.map(c => c.name);

// Helper to look up a category's color
export function getCategoryColor(name) {
    const cat = CATEGORIES.find(c => c.name === name);
    return cat ? cat.color : '#64748b';
}
