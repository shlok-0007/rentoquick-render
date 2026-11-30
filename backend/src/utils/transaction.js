const mongoose = require('mongoose');

/**
 * Run `fn(session)` in a MongoDB transaction and resolve with fn's return value.
 *
 * Mongoose 7 bundles MongoDB driver 5.x, whose `withTransaction()` resolves
 * with the commit command result and discards the callback's return value
 * (driver 6+ returns it). Callers here depend on the callback's value, so it is
 * captured explicitly. On a transient-error retry the latest attempt wins.
 */
async function runTransaction(fn) {
    let result;
    await mongoose.connection.transaction(async session => {
        result = await fn(session);
    });
    return result;
}

module.exports = { runTransaction };
