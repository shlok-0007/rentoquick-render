function couponDiscount(coupon, subtotal) {
    const discount = coupon.discountType === 'percentage'
        ? Math.round(subtotal * coupon.discountValue / 100)
        : coupon.discountValue;
    return Math.max(0, Math.min(subtotal, coupon.maxDiscountAmount || Infinity, discount));
}

module.exports = { couponDiscount };
