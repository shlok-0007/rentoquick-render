const catalog = require('../../../frontend/src/data/categories.json');
const rentalCategories = new Set(catalog.filter(({ name }) => name !== 'Other').map(({ name }) => name));

const restrictedTitle = /\b(?:disposable|single[ -]use|digital download|software licen[cs]e|account for rent|prescription medicine|protein powder|fireworks?|firearms?|ammunition|vape(?: pen)?|cigarettes?|gift cards?|event tickets?|pet food)\b|(?:दवा|गोला[ -]?बारूद|आतिशबाज़ी|सिगरेट|डिजिटल डाउनलोड|खाने का सामान)/iu;
const excludedItem = /^(?:food|grocer(?:y|ies)|snacks?|medicine|medication|supplements?|cosmetics|perfume|shampoo|soap|diapers?|ebooks?|subscription|alcohol|weapons?|service)(?:[ .!]+)?$/iu;

function checkListingEligibility({ title, category }) {
    if (!rentalCategories.has(category)) {
        return { code: 'RENTAL_CATEGORY_REQUIRED', message: 'Choose a specific category for the item. Other is unavailable for new listings.' };
    }
    const normalizedTitle = title.normalize('NFKC').trim();
    if (restrictedTitle.test(normalizedTitle) || excludedItem.test(normalizedTitle)) {
        return { code: 'ITEM_NOT_RENTABLE', message: 'List a reusable physical item that the renter can return. Consumables, digital goods, services and restricted items are excluded.' };
    }
    return null;
}

module.exports = { checkListingEligibility };
