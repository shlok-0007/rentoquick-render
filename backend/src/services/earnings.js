const Booking = require('../models/Booking');
const { fee, toPaise, fromPaise } = require('./commission');

const openStatuses = ['pending', 'confirmed', 'approved', 'active', 'extension_requested'];
const settled = row => ['paid', 'partially_refunded'].includes(row.paymentStatus) && row.paymentDetails?.verifiedAt;
const blocked = row => row.paymentDetails?.reconciliationRequired || row.refundDecisionPending
    || row.paymentStatus === 'refunded'
    || (row.paymentStatus === 'partially_refunded'
        && (!row.refunds?.length || row.refunds.some(refund => refund.rentalPaise == null)));

function earnedAmounts(row, parent = row) {
    if (!parent || parent.status !== 'completed' || (row.extensionOf && row.status !== 'extension_paid')
        || !settled(parent) || !settled(row) || blocked(parent) || blocked(row)) return null;
    const p = row.pricing;
    if (!p.version) return {
        legacyFee: toPaise(p.platformFee || 0) - (row.refunds || []).reduce((sum, item) => sum + item.renterFeePaise, 0),
        rentalSubtotal: toPaise(p.subtotal) - (row.refunds || []).reduce((sum, item) => sum + item.rentalPaise, 0),
    };
    const rentalSubtotal = toPaise(p.rentalSubtotal) - (row.refunds || []).reduce((sum, item) => sum + item.rentalPaise, 0);
    const ownerCommission = row.refunds?.some(item => item.rentalPaise)
        ? fee(rentalSubtotal, p.ownerCommissionRate) : toPaise(p.ownerCommission);
    const renterServiceFee = toPaise(p.renterServiceFee) - (row.refunds || []).reduce((sum, item) => sum + item.renterFeePaise, 0);
    return { rentalSubtotal, ownerCommission, renterServiceFee, ownerNetEarnings: rentalSubtotal - ownerCommission,
        platformGrossRevenue: ownerCommission + renterServiceFee };
}

function financialRows(filter) {
    return Booking.aggregate([
        { $match: filter },
        { $lookup: { from: Booking.collection.name, localField: 'extensionOf', foreignField: '_id', as: 'parents',
            pipeline: [{ $project: { status: 1, paymentStatus: 1, paymentDetails: 1, refunds: 1, refundDecisionPending: 1,
                returnedAt: 1, endDate: 1, timeline: 1 } }] } },
        { $project: { pricing: 1, status: 1, paymentStatus: 1, paymentDetails: 1, refunds: 1, refundDecisionPending: 1,
            extensionOf: 1, parents: 1, returnedAt: 1, startDate: 1, createdAt: 1, endDate: 1, timeline: 1 } },
    ]).cursor();
}

const empty = () => ({ rentalSubtotal: 0, ownerCommission: 0, renterServiceFee: 0, ownerNetEarnings: 0,
    platformGrossRevenue: 0, legacyFee: 0 });
const add = (target, amounts) => {
    for (const [key, value] of Object.entries(amounts)) target[key] += value;
};
const rupees = amounts => Object.fromEntries(Object.entries(amounts).map(([key, value]) => [key, fromPaise(value)]));

async function summarize(filter = {}, period) {
    const earned = empty();
    const pending = empty();
    const months = new Map();
    const platformPeriods = new Map();
    let cancellations = 0, refundCount = 0, refundPaise = 0, refundDecisionCount = 0, unknownLegacySplits = 0;
    let unallocatedRefunds = 0;
    for await (const row of financialRows(filter)) {
        const parent = row.extensionOf ? row.parents[0] : row;
        if (row.status === 'cancelled') cancellations++;
        if (row.refundDecisionPending) refundDecisionCount++;
        for (const refund of row.refunds || []) {
            refundPaise += refund.amountPaise;
            refundCount++;
            if (row.paymentStatus === 'partially_refunded' && refund.rentalPaise == null) unallocatedRefunds++;
        }
        const amounts = earnedAmounts(row, parent);
        if (amounts) {
            add(earned, amounts);
            if (!row.pricing.version) unknownLegacySplits++;
            const date = parent.returnedAt || parent.timeline?.find(entry => entry.status === 'completed')?.timestamp || parent.endDate;
            const month = date.toISOString().slice(0, 7);
            const data = months.get(month) || { _id: month, paise: 0, count: 0 };
            data.paise += amounts.ownerNetEarnings || 0;
            if (!row.extensionOf) data.count++;
            months.set(month, data);
            if (period) {
                const start = new Date(date.toISOString().slice(0, 10));
                if (period === 'weekly') start.setUTCDate(start.getUTCDate() - (start.getUTCDay() + 6) % 7);
                const key = period === 'monthly' ? month : start.toISOString().slice(0, 10);
                const group = platformPeriods.get(key) || { _id: key, paise: 0, count: 0 };
                group.paise += amounts.platformGrossRevenue || 0;
                if (!row.extensionOf) group.count++;
                platformPeriods.set(key, group);
            }
        } else if (row.pricing.version && parent && !blocked(row) && !blocked(parent)
            && openStatuses.includes(parent.status) && (openStatuses.includes(row.status) || row.status === 'extension_paid')) {
            add(pending, Object.fromEntries(Object.keys(empty()).filter(key => key !== 'legacyFee')
                .map(key => [key, toPaise(row.pricing[key])])));
            const month = parent.endDate.toISOString().slice(0, 7);
            const data = months.get(month) || { _id: month, paise: 0, count: 0 };
            data.pending = (data.pending || 0) + toPaise(row.pricing.ownerNetEarnings);
            months.set(month, data);
        }
    }
    return { earned: rupees(earned), pending: rupees(pending), cancellations, refundCount,
        refundAmount: fromPaise(refundPaise), refundDecisionCount, unallocatedRefunds, unknownLegacySplits,
        platformRevenue: [...platformPeriods.values()].sort((a, b) => a._id.localeCompare(b._id))
            .map(({ _id, paise, count }) => ({ _id, revenue: fromPaise(paise), count })),
        months: [...months.values()].sort((a,b) => a._id.localeCompare(b._id))
            .map(({ _id, paise, pending = 0, count }) => ({ _id, revenue: fromPaise(paise), pending: fromPaise(pending), count })) };
}

module.exports = { summarize, earnedAmounts };
