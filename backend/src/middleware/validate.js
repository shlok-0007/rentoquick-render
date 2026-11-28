const validate = (schema) => (req, res, next) => {
    try {
        req.body = schema.parse(req.body);
        next();
    } catch (err) {
        // Zod v4 exposes `issues`; `.errors` was removed.
        const issues = err?.issues || err?.errors;
        if (!err || !Array.isArray(issues)) return next(err);
        const errors = issues.map(e => ({ field: e.path.join('.'), message: e.message }));
        res.status(400).json({ success: false, message: errors[0]?.message || 'Validation failed', errors });
    }
};
module.exports = validate;
