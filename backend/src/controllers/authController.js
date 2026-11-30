const { runTransaction } = require('../utils/transaction');
const mongoose = require('mongoose');
const { getIO } = require('../utils/notifications');
const crypto = require('crypto');
const User = require('../models/User');
const { generateToken } = require('../utils/helpers');
const { sendVerificationEmail, sendPasswordResetEmail, sendWithBudget } = require('../utils/emailService');
const { isCloudinaryConfigured } = require('../utils/cloudinary');

// Keep the HTTP response inside the frontend's 15s axios timeout even when
// the email provider is slow or unreachable (e.g. Render free tier blocks
// outbound SMTP). The account is already created at this point, so a slow
// email must never make the UI report "Registration failed".
const EMAIL_RESPONSE_BUDGET_MS = Number(process.env.EMAIL_RESPONSE_BUDGET_MS) || 8000;
const accountFields = '_id name email avatar bio phone location role isVerified isEmailVerified verification referralCode referralCredits rating wishlist createdAt';

async function revokeSessions(user) {
    user.$inc('tokenVersion', 1);
    await user.save();
    getIO()?.in('session:' + user._id).disconnectSockets(true);
}

// POST /api/auth/register
exports.register = async (req, res, next) => {
    try {
        const { name, email, password, phone, referralCode } = req.body;

        const existing = await User.findOne({ email: email.toLowerCase() });
        if (existing) {
            return res.status(400).json({
                success: false,
                needsVerification: !existing.isEmailVerified,
                message: existing.isEmailVerified
                    ? 'Email already registered. Please log in instead.'
                    : 'This email is already registered but not verified. Open the verification page and tap Resend Code to get a new OTP.',
            });
        }

        const userData = { name, email, password, phone };

        // Generate OTP
        const otp = crypto.randomInt(100000, 1000000).toString();
        userData.emailVerificationOTP = otp;
        userData.emailVerificationExpires = new Date(Date.now() + 10 * 60 * 1000); // 10 mins

        const user = referralCode
            ? await runTransaction(async session => {
                const referrer = await User.findOneAndUpdate(
                    { referralCode: referralCode.toUpperCase() },
                    { $inc: { referralCredits: 50 } }, { session },
                );
                const [created] = await User.create([{ ...userData, referredBy: referrer?._id }], { session });
                return created;
            })
            : await User.create(userData);

        // Send OTP email (bounded so a blocked/slow provider can't stall the request)
        const emailResult = await sendWithBudget(sendVerificationEmail, user.email, otp, EMAIL_RESPONSE_BUDGET_MS);
        if (!emailResult.ok) {
            console.error(`[AUTH] Registration email delivery failed for ${user.email}: ${emailResult.error}`);
        }

        res.status(201).json({
            success: true,
            message: emailResult.ok
                ? 'Registration successful. Please verify your email.'
                : 'Account created, but the verification email could not be sent. Please use Resend Code to try again.',
            email: user.email,
            emailSent: emailResult.ok,
        });
    } catch (err) {
        next(err);
    }
};


// POST /api/auth/forgot-password
exports.forgotPassword = async (req, res, next) => {
    try {
        const { email } = req.body;
        if (typeof email !== 'string' || !email.trim()) return res.status(400).json({ success: false, message: 'Email is required' });
        const user = await User.findOne({ email: email.trim().toLowerCase() });
        if (!user) {
            return res.json({ success: true, message: 'If this email exists, a reset link has been sent' });
        }

        const resetToken = crypto.randomBytes(32).toString('hex');
        user.passwordResetToken = crypto.createHash('sha256').update(resetToken).digest('hex');
        user.passwordResetExpires = new Date(Date.now() + 10 * 60 * 1000);
        await user.save();

        const emailResult = await sendWithBudget(sendPasswordResetEmail, user.email, resetToken, EMAIL_RESPONSE_BUDGET_MS);
        if (!emailResult.ok) {
            console.error(`[AUTH] Password reset email delivery failed for ${user.email}: ${emailResult.error}`);
            return res.status(503).json({
                success: false,
                message: 'Could not send the password reset email. Please try again later.',
            });
        }

        res.json({ success: true, message: 'If this email exists, a reset link has been sent' });
    } catch (err) {
        next(err);
    }
};

// POST /api/auth/reset-password
exports.resetPassword = async (req, res, next) => {
    try {
        const { token, password } = req.body;
        if (typeof token !== 'string' || typeof password !== 'string' || password.length < 6) {
            return res.status(400).json({ success: false, message: 'A valid reset token and a password of at least 6 characters are required' });
        }
        const hashedToken = crypto.createHash('sha256').update(token).digest('hex');

        const user = await User.findOne({
            passwordResetToken: hashedToken,
            passwordResetExpires: { $gt: Date.now() },
        }).select('+passwordResetToken +passwordResetExpires');

        if (!user) {
            return res.status(400).json({ success: false, message: 'Invalid or expired reset token' });
        }

        user.password = password;
        user.passwordResetToken = undefined;
        user.passwordResetExpires = undefined;
        await revokeSessions(user);

        res.json({ success: true, message: 'Password reset successfully' });
    } catch (err) {
        next(err);
    }
};

// POST /api/auth/google
exports.googleLogin = async (req, res, next) => {
    try {
        const { credential } = req.body;
        const { OAuth2Client } = require('google-auth-library');
        const client = new OAuth2Client(process.env.GOOGLE_CLIENT_ID);

        const ticket = await client.verifyIdToken({
            idToken: credential,
            audience: process.env.GOOGLE_CLIENT_ID,
        });

        const payload = ticket.getPayload();
        const { email, name, picture, email_verified } = payload;

        if (!email_verified || !email) return res.status(401).json({ success: false, message: 'Google email verification required' });
        let user = await User.findOne({ email: email.toLowerCase() });

        if (!user) {
            user = await User.create({
                name,
                email: email.toLowerCase(),
                password: crypto.randomBytes(16).toString('hex'),
                avatar: picture || '',
                isEmailVerified: true,
                verification: { email: true, phone: false, identity: false },
            });
        }

        if (user.isSuspended) return res.status(403).json({ success: false, message: 'Account suspended' });
        if (!user.isEmailVerified) return res.json({ success: true, requiresVerification: true, email: user.email });
        const token = generateToken(user);
        const userSafe = await User.findById(user._id).select(accountFields);

        res.json({ success: true, token, user: userSafe });
    } catch (err) {
        console.error('Google login error:', err);
        res.status(401).json({ success: false, message: 'Google authentication failed' });
    }
};

// POST /api/auth/login
exports.login = async (req, res, next) => {
    try {
        const { email, password } = req.body;
        if (!email || !password) {
            return res.status(400).json({ success: false, message: 'Email and password required' });
        }

        const user = await User.findOne({ email: email.toLowerCase() }).select('+password');
        if (!user) {
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }

        const match = await user.matchPassword(password);
        if (!match) {
            return res.status(401).json({ success: false, message: 'Invalid credentials' });
        }

        if (user.isSuspended) return res.status(403).json({ success: false, message: 'Account suspended' });
        if (!user.isEmailVerified) return res.json({ success: true, requiresVerification: true, email: user.email });
        const token = generateToken(user);
        const userSafe = await User.findById(user._id).select(accountFields);
        res.json({ success: true, token, user: userSafe });
    } catch (err) {
        next(err);
    }
};

// GET /api/auth/me
exports.getMe = async (req, res, next) => {
    try {
        const user = await User.findById(req.user._id).select(accountFields);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        res.json({ success: true, user });
    } catch (err) {
        next(err);
    }
};

// PUT /api/auth/me
exports.updateProfile = async (req, res, next) => {
    try {
        const allowedFields = ['name', 'phone', 'bio', 'avatar', 'location'];
        const updates = {};
        for (const field of allowedFields) {
            if (req.body[field] !== undefined) {
                updates[field] = req.body[field];
            }
        }

        const user = await User.findByIdAndUpdate(req.user._id, updates, {
            new: true,
            runValidators: true,
        }).select(accountFields);
        res.json({ success: true, user });
    } catch (err) {
        next(err);
    }
};

// PUT /api/auth/change-password
exports.changePassword = async (req, res, next) => {
    try {
        const { currentPassword, newPassword } = req.body;
        if (typeof currentPassword !== 'string' || typeof newPassword !== 'string' || newPassword.length < 6) {
            return res.status(400).json({ success: false, message: 'New password must be at least 6 characters' });
        }
        const user = await User.findById(req.user._id).select('+password');
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });

        const match = await user.matchPassword(currentPassword);
        if (!match) return res.status(401).json({ success: false, message: 'Current password is incorrect' });

        user.password = newPassword;
        await revokeSessions(user);

        res.json({ success: true, message: 'Password updated successfully' });
    } catch (err) {
        next(err);
    }
};

// POST /api/auth/wishlist/:listingId
exports.toggleWishlist = async (req, res, next) => {
    try {
        const user = await User.findById(req.user._id);
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });

        const lid = req.params.listingId;
        const wishlist = user.wishlist || [];
        const idx = wishlist.indexOf(lid);

        if (idx > -1) {
            user.wishlist.splice(idx, 1);
        } else {
            user.wishlist.push(lid);
        }

        await user.save();
        res.json({ success: true, wishlist: user.wishlist, added: idx === -1 });
    } catch (err) {
        next(err);
    }
};

// GET /api/auth/profile/:id
exports.getPublicProfile = async (req, res, next) => {
    try {
        const user = await User.findById(req.params.id).select(
            'name avatar bio location rating isVerified createdAt'
        );
        if (!user) return res.status(404).json({ success: false, message: 'User not found' });
        res.json({ success: true, user });
    } catch (err) {
        next(err);
    }
};

// POST /api/auth/verify-email
exports.verifyEmail = async (req, res, next) => {
    try {
        const { email, otp } = req.body;
        if (typeof email !== 'string' || !email.trim()) return res.status(400).json({ success: false, message: 'Email is required' });
        const user = await User.findOne({ email: email.trim().toLowerCase() }).select('+emailVerificationOTP +emailVerificationExpires');

        if (!user) return res.status(404).json({ success: false, message: 'User not found' });

        if (user.isSuspended) return res.status(403).json({ success: false, message: 'Account suspended' });
        if (user.isEmailVerified) {
            return res.status(400).json({ success: false, message: 'Email already verified' });
        }

        if (typeof otp !== 'string' || !user.emailVerificationOTP || user.emailVerificationOTP !== otp) {
            return res.status(400).json({ success: false, message: 'Invalid OTP' });
        }

        if (!user.emailVerificationExpires || user.emailVerificationExpires <= Date.now()) {
            return res.status(400).json({ success: false, message: 'OTP expired' });
        }

        user.isEmailVerified = true;
        user.verification.email = true;
        user.emailVerificationOTP = undefined;
        user.emailVerificationExpires = undefined;
        await user.save();

        // Generate token after successful verification
        if (user.isSuspended) return res.status(403).json({ success: false, message: 'Account suspended' });
        if (!user.isEmailVerified) return res.json({ success: true, requiresVerification: true, email: user.email });
        const token = generateToken(user);
        const userSafe = await User.findById(user._id).select(accountFields);

        res.json({ success: true, message: 'Email verified successfully', token, user: userSafe });
    } catch (err) {
        next(err);
    }
};

// POST /api/auth/resend-otp
exports.resendOTP = async (req, res, next) => {
    try {
        const { email } = req.body;
        if (typeof email !== 'string' || !email.trim()) return res.status(400).json({ success: false, message: 'Email is required' });
        const otp = crypto.randomInt(100000, 1000000).toString();
        const emailAddress = email.trim().toLowerCase();
        const user = await User.findOneAndUpdate(
            { email: emailAddress, isEmailVerified: { $ne: true } },
            { $set: {
                emailVerificationOTP: otp,
                emailVerificationExpires: new Date(Date.now() + 10 * 60 * 1000),
            } },
        );
        if (!user) {
            if (await User.exists({ email: emailAddress })) {
                return res.status(400).json({ success: false, message: 'Email already verified' });
            }
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        const emailResult = await sendWithBudget(sendVerificationEmail, user.email, otp, EMAIL_RESPONSE_BUDGET_MS);
        if (!emailResult.ok) {
            console.error(`[AUTH] Resend email delivery failed for ${user.email}: ${emailResult.error}`);
            return res.status(503).json({
                success: false,
                message: 'Could not send the verification email. Please try again later.',
            });
        }

        res.json({ success: true, message: 'New OTP sent to your email' });
    } catch (err) {
        next(err);
    }
};

// POST /api/auth/avatar — Upload profile avatar
exports.uploadAvatar = async (req, res, next) => {
    try {
        if (!req.file) {
            return res.status(400).json({ success: false, message: 'No file uploaded' });
        }

        // Get the image URL — Cloudinary provides it in req.file.path, local needs manual path
        let avatarUrl;
        if (isCloudinaryConfigured) {
            avatarUrl = req.file.path; // Cloudinary URL
        } else {
            avatarUrl = `/uploads/avatars/${req.file.filename}`;
        }

        // Update user's avatar in database
        const user = await User.findByIdAndUpdate(
            req.user._id,
            { avatar: avatarUrl },
            { new: true }
        ).select(accountFields);

        if (!user) {
            return res.status(404).json({ success: false, message: 'User not found' });
        }

        res.json({ success: true, user, avatarUrl });
    } catch (err) {
        next(err);
    }
};
