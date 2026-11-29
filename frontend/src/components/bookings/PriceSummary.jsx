import { formatINR, formatRate } from '../../lib/marketplaceFormat';

export default function PriceSummary({ pricing, discount, owner = false, extension = false }) {
    if (!pricing) return null;
    const modern = Boolean(pricing.version);
    const rows = [
        ['Rental subtotal', pricing.rentalSubtotal ?? pricing.subtotal],
        [modern ? 'Renter service fee (' + formatRate(pricing.renterServiceFeeRate) + ')' : 'Historical platform fee',
            pricing.renterServiceFee ?? pricing.platformFee],
        [extension ? 'Additional refundable deposit' : 'Refundable security deposit', pricing.securityDeposit],
    ];
    if (pricing.couponDiscount) rows.push(['Coupon discount', -pricing.couponDiscount]);
    if (pricing.referralCredit) rows.push(['Referral credit', -pricing.referralCredit]);
    if (discount && !pricing.couponDiscount && !pricing.referralCredit) rows.push(['Discounts and credits', -discount]);
    if (Number.isFinite(pricing.taxes)) rows.push(['Taxes', pricing.taxes]);

    return <div className="rounded-2xl border border-surface-200 bg-white p-4">
        <dl className="space-y-2 text-sm text-surface-800">
            {rows.map(([label, value]) => <div className="flex justify-between gap-4" key={label}>
                <dt>{label}</dt><dd className="shrink-0 tabular-nums">{formatINR(value)}</dd>
            </div>)}
            <div className="flex justify-between gap-4 border-t border-surface-200 pt-3 text-base font-bold text-surface-950">
                <dt>{extension ? 'Additional payable' : 'Total payable'}</dt><dd className="shrink-0 tabular-nums">{formatINR(pricing.totalAmount)}</dd>
            </div>
        </dl>
        {owner && (modern ? <div className="mt-3 space-y-2 border-t border-surface-200 pt-3 text-sm"><dl className="space-y-2">
            <div className="flex justify-between gap-4"><dt>Owner commission ({formatRate(pricing.ownerCommissionRate)})</dt><dd>{formatINR(pricing.ownerCommission)}</dd></div>
            <div className="flex justify-between gap-4 font-semibold"><dt>Booked owner net</dt><dd>{formatINR(pricing.ownerNetEarnings)}</dd></div>
            </dl><p className="text-xs text-surface-600">See Analytics for recognized earnings.</p>
        </div> : <p className="mt-3 text-sm text-surface-600">Historical owner split unavailable.</p>)}
    </div>;
}
