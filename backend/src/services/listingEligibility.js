const catalog = require('../../../frontend/src/data/categories.json');
const rentalCategoryNames = catalog.filter(({ name }) => name !== 'Other').map(({ name }) => name);
const rentalCategories = new Set(rentalCategoryNames);

const restrictedTitle = /\b(?:disposable|single[ -]use|digital download|software licen[cs]e|account for rent|prescription medicine|protein powder|fireworks?|firearms?|ammunition|vape(?: pen)?|cigarettes?|gift cards?|event tickets?|pet food|catering service|cleaning service|photography service)\b|(?:दवा|गोला[ -]?बारूद|आतिशबाज़ी|सिगरेट|डिजिटल डाउनलोड|खाने का सामान)/iu;
const excludedItem = /^(?:food|grocer(?:y|ies)|snacks?|medicine|medication|supplements?|cosmetics|perfume|shampoo|soap|diapers?|ebooks?|subscription|alcohol|weapons?|service)(?:[ .!]+)?$/iu;
const excludedCategory = /\b(?:food|grocer(?:y|ies)|beverages?|snacks?|confectionery|supplements?|medicines?|cosmetics|digital goods|services|consumables|tobacco)\b/iu;
const consumable = /\b(?:edibles?|grocer(?:y|ies)|food|snacks?|meal|beverages?|soft drinks?|energy drinks?|bottled water|juice|cola|coca[ -]?cola|pepsi|sprite|fanta|red bull|milk|paneer|yogurt|curd|ghee|bread|biscuits?|cookies?|chocolates?|cand(?:y|ies)|ice[ -]?cream|chips|popcorn|cakes?|pizza|burgers?|sandwich(?:es)?|biryani|samosas?|tiramisu|mithai|laddu|laddoo|gulab jamun|rasgulla|namkeen|noodles|maggi|rice|wheat|atta|lentils?|(?:fresh|dried) fruits?|vegetables?|bananas?|mango(?:es)?|apples?|tea|coffee|beer|wine|whisk(?:e)?y|perfume|shampoo|detergent|deodorant|skincare|cosmetics|diapers?|toothpaste|medicines?|painkillers?|vitamins?)\b|(?:बिस्कुट|चॉकलेट|आइसक्रीम|आइस क्रीम|नमकीन|बिरयानी|समोसा|दूध|दही|चावल|आटा|सब्ज़ी|सब्जी|पिज़्ज़ा|पिज्जा|जूस|कोल्ड ड्रिंक|चायपत्ती|चिप्स)/iu;
const reusablePhrases = /\b(?:apple\s+(?:iphone|ipad|mac(?:book)?|watch|airpods|vision pro|tv|pencil)|(?:food|juice|milk|tea|coffee|wine|pizza|rice|chocolate|popcorn|ice[ -]?cream|bread|cake|sandwich|burger|vegetable)\s+(?:maker|machine|mixer|processor|blender|cooker|grinder|dispenser|fountain|oven|toaster|warmer|steamer|chiller|fridge|cooler|press|pan|stand|rack|carafe|kettle|set of cups|cups?|glasses|mou?ld|slicer|scale|container|storage|dehydrator)(?:s)?|kitchen scale|chocolate brown|food grade|computer chips?|poker chips?|(?:tea|coffee|wine|juice)\s+(?:set|table))\b/giu;
const blockedMessage = 'This item cannot be rented. List a reusable physical item that can be returned. Food, consumables, digital goods, services and restricted items are excluded.';
const unconfirmedMessage = 'We could not confirm this item is eligible for rental. Enter a specific reusable product and choose its category.';

function blockedItem({ title = '', category = '' }) {
    const normalized = title.normalize('NFKC').trim();
    return restrictedTitle.test(normalized) || excludedItem.test(normalized)
        || excludedCategory.test(category)
        || consumable.test(normalized.replace(reusablePhrases, ''));
}

function rentalRejection(code = 'ITEM_NOT_RENTABLE') {
    return { code, message: code === 'RENTAL_ELIGIBILITY_UNCONFIRMED' ? unconfirmedMessage : blockedMessage };
}

// Provider confidence describes product identification. Eligibility must be explicit.
function assessProductMatch(product, match) {
    if (blockedItem(product) || match.rentalEligible === false || blockedItem({ category: match.standardizedCategory })) {
        return rentalRejection();
    }
    if (match.rentalEligible !== true || !rentalCategories.has(match.standardizedCategory)) {
        return rentalRejection('RENTAL_ELIGIBILITY_UNCONFIRMED');
    }
    return checkListingEligibility({ title: product.title, category: match.standardizedCategory });
}

function checkListingEligibility({ title, category }) {
    if (blockedItem({ title, category })) return rentalRejection();
    if (!rentalCategories.has(category)) {
        return { code: 'RENTAL_CATEGORY_REQUIRED', message: 'Choose a specific category for the item. Other is unavailable for new listings.' };
    }
    return null;
}

module.exports = { checkListingEligibility, blockedItem, rentalRejection, assessProductMatch, rentalCategoryNames };
