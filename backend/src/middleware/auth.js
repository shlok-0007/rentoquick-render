const jwt = require('jsonwebtoken');
const User = require('../models/User');

async function authenticate(token) {
    const decoded = jwt.verify(token, process.env.JWT_SECRET, { algorithms: ['HS256'] });
    if (!decoded.id || decoded.type || !Number.isInteger(decoded.v)) return null;
    const user = await User.findById(decoded.id);
    if (!user?.isEmailVerified || user.isSuspended || decoded.v !== user.tokenVersion) return null;
    return user;
}

exports.authenticate = authenticate;

exports.protect = async (req, res, next) => {
    try {
        if (req.headers.authorization?.startsWith('Bearer ')) {
            req.user = await authenticate(req.headers.authorization.slice(7));
        }
        if (!req.user) return res.status(401).json({ success: false, message: 'Invalid or expired session' });
    } catch {
        return res.status(401).json({ success: false, message: 'Invalid or expired session' });
    }
    next();
};

exports.authorize = (...roles) => (req, res, next) => {
    if (!roles.includes(req.user?.role)) return res.status(403).json({ success: false, message: 'Insufficient permissions' });
    next();
};

exports.optionalAuth = async (req, _res, next) => {
    try {
        if (req.headers.authorization?.startsWith('Bearer ')) {
            req.user = await authenticate(req.headers.authorization.slice(7));
        }
    } catch { /* No authenticated identity */ }
    next();
};
