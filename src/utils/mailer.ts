import { createTransport, type Transporter } from 'nodemailer';

let transporter: Transporter | undefined;

const isConfigured = () =>
    Boolean(process.env.SMTP_HOST && process.env.SMTP_USER);

const getTransporter = () => {
    transporter ??= createTransport({
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT) || 465,
        // Port 465 uses implicit TLS; other ports upgrade with STARTTLS.
        secure: (Number(process.env.SMTP_PORT) || 465) === 465,
        auth: {
            user: process.env.SMTP_USER,
            pass: process.env.SMTP_PASS,
        },
    });
    return transporter;
};

export const getAppUrl = () =>
    (
        process.env.APP_URL ||
        process.env.FRONTEND_ORIGIN ||
        'http://localhost:5173'
    ).replace(/\/+$/, '');

export async function sendPasswordResetEmail(
    to: string,
    firstName: string,
    token: string,
    expiresInMinutes: number
): Promise<void> {
    const link = `${getAppUrl()}/reset-password?token=${token}`;

    // Without SMTP settings (local development) the link is printed instead of mailed.
    if (!isConfigured()) {
        console.log(
            `[mail] SMTP is not configured. Reset link for ${to}: ${link}`
        );
        return;
    }

    await getTransporter().sendMail({
        from: process.env.MAIL_FROM || process.env.SMTP_USER,
        to,
        subject: 'Reset your Friendo password',
        text:
            `Hi ${firstName},\n\n` +
            `Use this link to choose a new password. It expires in ${expiresInMinutes} minutes:\n${link}\n\n` +
            'If you did not ask for this, you can ignore this email.',
        html:
            `<p>Hi ${firstName},</p>` +
            `<p>Use the button below to choose a new password. The link expires in ${expiresInMinutes} minutes.</p>` +
            `<p><a href="${link}">Reset password</a></p>` +
            `<p>If you did not ask for this, you can ignore this email.</p>`,
    });
}
