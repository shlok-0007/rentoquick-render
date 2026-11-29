const mongoose = require('mongoose');

module.exports = mongoose.model('ConditionPhoto', new mongoose.Schema({
    booking: { type: mongoose.Schema.Types.ObjectId, ref: 'Booking', required: true, index: true },
    mime: { type: String, required: true },
    data: { type: Buffer, required: true },
}, { timestamps: true }));
