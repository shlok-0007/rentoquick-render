import { z } from 'zod';
import { basicInfoSchema, pricingSchema, locationSchema } from './listingSchema';
import citiesData from '../data/cities.json';

export const steps = ['Basic Info', 'Pricing', 'Location', 'Details'];

export const STEP_FIELDS = [
    ["title", "description", "category", "condition", "images"],
    ["pricePerDay", "pricePerWeek", "pricePerMonth", "securityDeposit", "minRentalDays", "maxRentalDays"],
    ["location.state", "location.city", "location.address", "location.pincode", "location.coordinates"]
];

// Derive states & city map from cities.json (static data — computed once)
export const STATES = [...new Set(citiesData.map(c => c.state))].sort();

export const STATE_CITY_MAP = (() => {
    const map = {};
    citiesData.forEach(c => {
        if (!map[c.state]) map[c.state] = [];
        map[c.state].push(c.name);
    });
    Object.keys(map).forEach(s => map[s].sort());
    return map;
})();

export const step0Schema = basicInfoSchema;
export const step1Schema = pricingSchema;
export const step2Schema = z.object({ location: locationSchema });

// Friendly label map for toast error messages
export const FIELD_LABELS = {
    title: 'Title',
    description: 'Description',
    category: 'Category',
    condition: 'Condition',
    images: 'Images',
    pricePerDay: 'Price Per Day',
    pricePerWeek: 'Price Per Week',
    pricePerMonth: 'Price Per Month',
    securityDeposit: 'Security Deposit',
    minRentalDays: 'Min Rental Days',
    maxRentalDays: 'Max Rental Days',
    'location.state': 'State',
    'location.city': 'City',
    'location.address': 'Address',
    'location.pincode': 'Pincode',
    'location.coordinates': 'Location',
};

