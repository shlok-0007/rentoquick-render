const nodemailer = require('nodemailer');

// ─────────────────────────────────────────────────────────────────────────────
// Provider selection
//
// Render's FREE web services block all outbound traffic to SMTP ports
// (25, 465, 587). A Gmail/nodemailer transport therefore hangs until the TCP
// timeout (2–3 minutes) and then fails — which used to stall registration
// past the frontend's 15s axios timeout, so the UI reported "Registration
// failed" even though the account had been created.
//
// Set RESEND_API_KEY or BREVO_API_KEY to send over HTTPS instead (works on
// Render's free plan). SMTP stays as the fallback for local development or
// paid Render instances, protected by short timeouts.
// ─────────────────────────────────────────────────────────────────────────────

const HTTP_TIMEOUT_MS = Number(process.env.EMAIL_HTTP_TIMEOUT_MS) || 7000;
const SMTP_CONNECTION_TIMEOUT_MS = Number(process.env.EMAIL_SMTP_CONNECTION_TIMEOUT_MS) || 10000;

const readSetting = (key) =>
    (process.env[key] || '').trim().replace(/^(["'])(.*)\1$/, '$2').trim();

const getHttpProvider = () => {
    if (readSetting('GMAIL_REFRESH_TOKEN')) return 'gmail';
    if (readSetting('RESEND_API_KEY')) return 'resend';
    if (readSetting('BREVO_API_KEY')) return 'brevo';
    return null;
};

const getSmtpCredentials = () => {
    // render.yaml uses EMAIL_USER / EMAIL_PASS; retain SMTP_* aliases for
    // existing local deployments and other SMTP providers.
    const user = (process.env.SMTP_USER || process.env.EMAIL_USER || '').trim();
    const rawPass = (process.env.SMTP_PASS || process.env.EMAIL_PASS || '').trim();
    const host = process.env.SMTP_HOST || 'smtp.gmail.com';
    const isGmail = host.toLowerCase() === 'smtp.gmail.com' || process.env.EMAIL_SERVICE?.toLowerCase() === 'gmail';
    // Google displays App Passwords in groups separated by spaces. Those spaces
    // are visual only and must not be sent as part of the SMTP password.
    const pass = isGmail
        ? rawPass.replace(/\s+/g, '')
        : rawPass;
    if (!user || !pass) {
        throw new Error('Email credentials are not configured. Set EMAIL_USER and EMAIL_PASS (or SMTP_USER and SMTP_PASS) in the backend environment.');
    }
    if (isGmail && pass.length !== 16) {
        throw new Error(`Gmail SMTP requires a 16-character Google App Password; the configured password is ${pass.length} characters after spaces are removed. Check backend/.env (or the backend service environment) and restart the backend.`);
    }
    return { user, pass };
};

/**
 * Builds a nodemailer transporter using SMTP settings from environment.
 * Defaults to Gmail on port 587 with STARTTLS. (6.6)
 *
 * `family: 4` is important on Render: Render does not support IPv6, and
 * Node's DNS resolver can otherwise pick an AAAA record and hang.
 */
const createTransporter = () => {
    const auth = getSmtpCredentials();
    return nodemailer.createTransport({
        host: process.env.SMTP_HOST || 'smtp.gmail.com',
        port: Number(process.env.SMTP_PORT) || 587,
        secure: process.env.SMTP_SECURE === 'true',
        requireTLS: true,
        auth,
        family: 4,
        connectionTimeout: SMTP_CONNECTION_TIMEOUT_MS,
        greetingTimeout: SMTP_CONNECTION_TIMEOUT_MS,
        socketTimeout: SMTP_CONNECTION_TIMEOUT_MS * 2,
    });
};

const buildFromAddress = () => {
    const name = process.env.SMTP_FROM_NAME || 'RentoQuick';
    const email = process.env.SMTP_USER || process.env.EMAIL_USER || 'noreply@rentoquick.com';
    return `"${name}" <${email}>`;
};

const getHttpSender = (provider) => {
    const from = readSetting('EMAIL_FROM');
    const address = readSetting('EMAIL_FROM_ADDRESS');
    const sender = provider === 'resend'
        ? from || address
        : address || from.match(/<([^<>]+)>$/)?.[1]?.trim() || from;

    if (!sender || !/^[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+$/.test(sender.match(/<([^<>]+)>$/)?.[1] || sender)) {
        const setting = provider === 'resend' ? 'EMAIL_FROM' : 'EMAIL_FROM_ADDRESS';
        throw new Error(`Set ${setting} to a valid sender verified by ${provider === 'resend' ? 'Resend' : 'Brevo'}.`);
    }
    return sender;
};

const readResponseBody = async (res) => {
    const text = await res.text();
    try {
        return JSON.parse(text);
    } catch {
        return { raw: text };
    }
};

async function sendWithGmail({ to, subject, html }) {
    const sender = readSetting('GMAIL_SENDER');
    const clientId = readSetting('GMAIL_OAUTH_CLIENT_ID');
    const clientSecret = readSetting('GMAIL_OAUTH_CLIENT_SECRET');
    if (!sender || !clientId || !clientSecret) throw new Error('Configure Gmail sender and OAuth credentials');
    const signal = AbortSignal.timeout(HTTP_TIMEOUT_MS);
    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST', signal,
        body: new URLSearchParams({
            client_id: clientId, client_secret: clientSecret,
            refresh_token: readSetting('GMAIL_REFRESH_TOKEN'), grant_type: 'refresh_token',
        }),
    });
    const token = await tokenResponse.json();
    if (!tokenResponse.ok || !token.access_token) throw new Error('Gmail authorization failed (' + tokenResponse.status + ')');
    const composer = nodemailer.createTransport({ streamTransport: true, buffer: true, newline: 'windows' });
    const { message } = await composer.sendMail({ from: { name: 'RentoQuick', address: sender }, to, subject, html });
    const response = await fetch('https://gmail.googleapis.com/gmail/v1/users/' + encodeURIComponent(sender) + '/messages/send', {
        method: 'POST', signal,
        headers: { Authorization: 'Bearer ' + token.access_token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ raw: message.toString('base64url') }),
    });
    if (!response.ok) throw new Error('Gmail send failed (' + response.status + ')');
    return response.json();
}

const sendWithResend = async ({ to, subject, html }) => {
    const from = getHttpSender('resend');
    const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
            Authorization: `Bearer ${readSetting('RESEND_API_KEY')}`,
            'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, html }),
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    const body = await readResponseBody(res);
    if (!res.ok) {
        throw new Error(`Resend responded ${res.status}: ${body?.message || body?.raw || 'unknown error'}`);
    }
    console.log(`Email sent to ${to} via Resend - id: ${body?.id || 'n/a'}`);
    return body;
};

const sendWithBrevo = async ({ to, subject, html }) => {
    const sender = { name: process.env.EMAIL_FROM_NAME || 'RentoQuick', email: getHttpSender('brevo') };
    const res = await fetch('https://api.brevo.com/v3/smtp/email', {
        method: 'POST',
        headers: {
            'api-key': readSetting('BREVO_API_KEY'),
            'Content-Type': 'application/json',
            Accept: 'application/json',
        },
        body: JSON.stringify({
            sender,
            to: [{ email: to }],
            subject,
            htmlContent: html,
        }),
        signal: AbortSignal.timeout(HTTP_TIMEOUT_MS),
    });
    const body = await readResponseBody(res);
    if (!res.ok) {
        throw new Error(`Brevo responded ${res.status}: ${body?.message || body?.raw || 'unknown error'}`);
    }
    console.log(`Email sent to ${to} via Brevo - id: ${body?.messageId || 'n/a'}`);
    return body;
};

const sendEmail = async ({ to, subject, html }) => {
    const provider = getHttpProvider();
    if (provider === 'gmail') return sendWithGmail({ to, subject, html });
    if (provider === 'resend') return sendWithResend({ to, subject, html });
    if (provider === 'brevo') return sendWithBrevo({ to, subject, html });

    const transporter = createTransporter();
    const info = await transporter.sendMail({ from: buildFromAddress(), to, subject, html });
    console.log(`Email sent to ${to} - messageId: ${info.messageId}`);
    return info;
};

// 4.9 — Return { ok, error } so caller can surface failures
const sendVerificationEmail = async (email, otp) => {
    try {
        await sendEmail({
            to: email,
            subject: 'Your RentoQuick Verification Code',
            html: `
                <div style="font-family: 'Segoe UI', sans-serif; max-width: 520px; margin: auto; background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08);">
                    <div style="background: linear-gradient(135deg,#de6b6b,#e8534b); padding: 32px; text-align:center;">
                        <h1 style="color:#fff; margin:0; font-size:24px; letter-spacing:1px;">RentoQuick</h1>
                        <p style="color:rgba(255,255,255,0.85); margin:4px 0 0; font-size:13px;">P2P Rental Marketplace</p>
                    </div>
                    <div style="padding: 36px 32px;">
                        <h2 style="color:#222; margin-top:0;">Verify Your Email Address</h2>
                        <p style="color:#555; font-size:15px; line-height:1.6;">Thanks for joining! Enter the code below to verify your email address.</p>
                        <div style="background:#fff5f5; border: 2px dashed #de6b6b; border-radius:12px; padding: 24px; text-align:center; margin: 28px 0;">
                            <p style="margin:0 0 8px; font-size:12px; color:#888; text-transform:uppercase; letter-spacing:2px;">Your verification code</p>
                            <div style="font-size:42px; font-weight:800; letter-spacing:12px; color:#de6b6b;">${otp}</div>
                        </div>
                        <p style="color:#888; font-size:13px; text-align:center;">This code expires in <strong>10 minutes</strong>.</p>
                    </div>
                    <div style="background:#f9f9f9; padding: 20px 32px; text-align:center; font-size:12px; color:#aaa;">&copy; ${new Date().getFullYear()} RentoQuick. All rights reserved.</div>
                </div>
            `,
        });
        return { ok: true };
    } catch (err) {
        console.error(`[EMAIL] Failed to send OTP to ${email}:`, err.message);
        return { ok: false, error: err.message };
    }
};

const sendPasswordResetEmail = async (email, resetToken) => {
    try {
        const publicUrl = process.env.CLIENT_URL || process.env.FRONTEND_URL || process.env.RENDER_EXTERNAL_URL;
        if (!publicUrl && process.env.NODE_ENV === 'production') {
            throw new Error('Configure CLIENT_URL with the public application URL for password resets.');
        }
        const resetUrl = new URL(`/reset-password/${resetToken}`, publicUrl || 'http://localhost:5173').href;
        await sendEmail({
            to: email,
            subject: 'Reset Your RentoQuick Password',
            html: `
                <div style="font-family: 'Segoe UI', sans-serif; max-width: 520px; margin: auto; background: #fff; border-radius: 16px; overflow: hidden; box-shadow: 0 4px 24px rgba(0,0,0,0.08);">
                    <div style="background: linear-gradient(135deg,#de6b6b,#e8534b); padding: 32px; text-align:center;">
                        <h1 style="color:#fff; margin:0; font-size:24px;">RentoQuick</h1>
                    </div>
                    <div style="padding: 36px 32px;">
                        <h2 style="color:#222; margin-top:0;">Password Reset Request</h2>
                        <p style="color:#555; font-size:15px; line-height:1.6;">We received a request to reset your password.</p>
                        <div style="text-align:center; margin: 32px 0;">
                            <a href="${resetUrl}" style="display:inline-block; padding:14px 32px; background:#de6b6b; color:#fff; border-radius:10px; text-decoration:none; font-weight:700; font-size:15px;">Reset Password</a>
                        </div>
                        <p style="color:#888; font-size:13px; text-align:center;">This link expires in <strong>10 minutes</strong>.</p>
                    </div>
                    <div style="background:#f9f9f9; padding: 20px 32px; text-align:center; font-size:12px; color:#aaa;">&copy; ${new Date().getFullYear()} RentoQuick. All rights reserved.</div>
                </div>
            `,
        });
        return { ok: true };
    } catch (err) {
        console.error(`[EMAIL] Failed to send reset email to ${email}:`, err.message);
        return { ok: false, error: err.message };
    }
};

/**
 * Runs an email send with a hard response budget. The HTTP request returns
 * quickly even when the provider is unreachable, and the underlying send keeps
 * running in the background (its own timeout will end it).
 */
const sendWithBudget = async (sendFn, email, arg, budgetMs) => {
    const budget = Number(budgetMs) || Number(process.env.EMAIL_RESPONSE_BUDGET_MS) || 8000;
    let timer;
    const timeout = new Promise((resolve) => {
        timer = setTimeout(
            () => resolve({ ok: false, error: `Email provider did not respond within ${budget}ms` }),
            budget
        );
    });
    try {
        return await Promise.race([sendFn(email, arg), timeout]);
    } finally {
        clearTimeout(timer);
    }
};

const verifyEmailConfig = async () => {
    try {
        const provider = getHttpProvider();
        if (provider === 'gmail') {
            console.log('Email delivery: Gmail HTTP API');
            return;
        }
        if (provider) {
            try {
                getHttpSender(provider);
            } catch (err) {
                console.warn(`[EMAIL] ${err.message}`);
                return;
            }
            if (readSetting('RESEND_API_KEY') && readSetting('BREVO_API_KEY')) {
                console.warn('[EMAIL] Both email API keys are set. Resend is active. Remove RESEND_API_KEY to use Brevo.');
            }
            console.log(`Email delivery: ${provider === 'resend' ? 'Resend' : 'Brevo'} HTTP API (SMTP bypassed)`);
            return;
        }
        getSmtpCredentials();
        const transporter = createTransporter();
        await transporter.verify();
        console.log('SMTP connection verified - emails will be delivered via', process.env.SMTP_HOST || 'smtp.gmail.com');
    } catch (err) {
        console.warn('SMTP connection failed:', err.message);
        console.warn('   Configure EMAIL_USER and EMAIL_PASS (or SMTP_USER and SMTP_PASS) in the backend environment. For Gmail, the password must be an App Password.');
        console.warn('   NOTE: Render free web services block outbound SMTP (ports 25/465/587). Set RESEND_API_KEY or BREVO_API_KEY to send over HTTPS.');
    }
};

module.exports = {
    sendEmail,
    sendVerificationEmail,
    sendPasswordResetEmail,
    sendWithBudget,
    getHttpProvider,
    verifyEmailConfig,
};
