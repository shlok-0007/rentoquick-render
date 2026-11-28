const mongoose = require('mongoose');
const User = require('../models/User');

const connectDB = async () => {
    try {
        const conn = await mongoose.connect(process.env.MONGO_URI || 'mongodb://localhost:27017/rentoquick');
        // The legacy TTL index deletes users when their verification codes expire.
        try {
            await User.collection.dropIndex('idx_email_verify_expires');
        } catch (error) {
            if (error.code !== 26 && error.code !== 27) throw error;
        }
        console.log(`\n✅ MongoDB Connected: ${conn.connection.host}`);
    } catch (error) {
        console.error(`\n❌ Error: ${error.message}`);
        process.exit(1);
    }
};

module.exports = connectDB;
