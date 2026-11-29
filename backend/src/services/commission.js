const DAY = 86400000;
const toPaise = value => Math.round(value * 100);
const fromPaise = value => value / 100;
const fee = (base, rate) => Math.round(base * Math.round(rate * 10000) / 10000);

function readRate(name, fallback) {
    const raw = process.env[name];
    if (raw === undefined) return fallback;
    const value = Number(raw);
    if (!raw.trim() || !Number.isFinite(value) || value < 0 || value > 1
        || Math.abs(value * 10000 - Math.round(value * 10000)) > 1e-8) {
        throw new Error(name + ' must be a decimal rate from 0 to 1 in whole basis points');
    }
    return value;
}

const settings = {
    ownerCommissionRate: readRate('OWNER_COMMISSION_RATE', 0.05),
    renterServiceFeeRate: readRate('RENTER_SERVICE_FEE_RATE', 0.03),
};

function priceDays(listing, days, { extension = false, rates = settings } = {}) {
    if (!Number.isInteger(days) || days < 1) throw new Error('Invalid rental duration');
    const pricePerDay = days >= 30 && listing.pricePerMonth ? listing.pricePerMonth / 30
        : days >= 7 && listing.pricePerWeek ? listing.pricePerWeek / 7 : listing.pricePerDay;
    const subtotal = Math.round(pricePerDay * days);
    const base = toPaise(subtotal);
    const deposit = extension ? 0 : toPaise(listing.securityDeposit || 0);
    const ownerCommission = fee(base, rates.ownerCommissionRate);
    const renterServiceFee = fee(base, rates.renterServiceFeeRate);
    return {
        version: 1, ...rates, pricePerDay, subtotal, rentalSubtotal: subtotal,
        securityDeposit: fromPaise(deposit), ownerCommission: fromPaise(ownerCommission),
        ownerNetEarnings: fromPaise(base - ownerCommission), renterServiceFee: fromPaise(renterServiceFee),
        platformFee: fromPaise(renterServiceFee), platformGrossRevenue: fromPaise(ownerCommission + renterServiceFee),
        totalAmount: fromPaise(base + deposit + renterServiceFee),
    };
}

const calcPricing = (listing, start, end, options) => priceDays(listing, Math.ceil((end - start) / DAY), options);

function applyDiscounts(pricing, couponDiscount, referralCredit) {
    return { ...pricing, couponDiscount, referralCredit,
        totalAmount: fromPaise(toPaise(pricing.totalAmount) - toPaise(couponDiscount) - toPaise(referralCredit)) };
}

const quoteKey = p => JSON.stringify([p.rentalSubtotal, p.ownerCommissionRate, p.renterServiceFeeRate,
    p.securityDeposit, p.totalAmount, p.couponDiscount, p.referralCredit]);

module.exports = { calcPricing, priceDays, settings, toPaise, fromPaise, fee, quoteKey, applyDiscounts };
