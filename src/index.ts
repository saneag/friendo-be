import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';

import Database from './db';

import userRoutes from './routes/userRoutes';
import postRoutes from './routes/postRoutes';
import { apiLimiter } from './shared/rateLimiters';
import { uploadsRoot } from './utils/uploads';
import { getVersion } from './utils/version';

const app = express();

// Set TRUST_PROXY to the number of reverse proxies in front of the API so rate
// limits see the real client address (for example 1 behind a single Nginx).
if (process.env.TRUST_PROXY) {
    app.set(
        'trust proxy',
        Number.isInteger(Number(process.env.TRUST_PROXY))
            ? Number(process.env.TRUST_PROXY)
            : process.env.TRUST_PROXY
    );
}

// Images are loaded by the frontend from another origin, so they must stay embeddable.
app.use(helmet({ crossOriginResourcePolicy: { policy: 'cross-origin' } }));

// FRONTEND_ORIGIN may list several origins, separated by commas.
const allowedOrigins = (process.env.FRONTEND_ORIGIN || 'http://localhost:3000')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
// Credentials (the auth cookies) are only ever shared with the frontend origins.
app.use(cors({ origin: allowedOrigins, credentials: true }));
app.use(express.json({ limit: '1mb' }));
app.use(cookieParser());

// CSRF defence on top of SameSite cookies: browsers always send an Origin header
// on requests that change data, and it must be the frontend.
app.use((req, res, next) => {
    const isSafeMethod = ['GET', 'HEAD', 'OPTIONS'].includes(req.method);
    const origin = req.headers.origin;
    const forwardedHost = req.headers['x-forwarded-host'];
    const requestHost =
        (Array.isArray(forwardedHost) ? forwardedHost[0] : forwardedHost)
            ?.split(',')[0]
            .trim() || req.headers.host;
    let isSameHost: boolean;
    try {
        isSameHost = !!origin && new URL(origin).host === requestHost;
    } catch {
        isSameHost = false;
    }
    if (
        !isSafeMethod &&
        origin &&
        !allowedOrigins.includes(origin) &&
        !isSameHost
    ) {
        res.status(403).json({
            message:
                'This website address is not allowed to use the server. Please contact the site administrator.',
        });
        return;
    }
    next();
});
app.use(
    '/uploads',
    express.static(uploadsRoot, {
        // Uploaded names contain a random UUID, so a file's content never changes.
        maxAge: '1y',
        immutable: true,
        setHeaders: (res) => {
            // Uploads must never run as a page, even if a file is not a real image.
            res.setHeader(
                'Content-Security-Policy',
                "default-src 'none'; sandbox"
            );
            res.setHeader('X-Content-Type-Options', 'nosniff');
        },
    })
);
// Public so monitoring and deploy tools can read it; it exposes no user data.
app.get('/api/version', (_req, res) => {
    res.json(getVersion());
});
app.use('/api/hf', apiLimiter, userRoutes, postRoutes);

// Upload and body-parsing errors would otherwise reach the user as an HTML error page.
app.use(
    (
        error: { code?: string; status?: number; message?: string },
        _req: express.Request,
        res: express.Response,
        _next: express.NextFunction
    ) => {
        if (error.code === 'LIMIT_FILE_SIZE') {
            res.status(413).json({
                message: 'The image is too large. Choose one under 5 MB.',
            });
        } else if (error.message?.startsWith('Only JPEG')) {
            res.status(400).json({ message: error.message });
        } else if (error.code?.startsWith('LIMIT_')) {
            res.status(400).json({
                message: 'Choose a single image to upload.',
            });
        } else if (error.status && error.status < 500) {
            res.status(error.status).json({
                message:
                    'The request could not be understood. Please try again.',
            });
        } else {
            console.error(error);
            res.status(500).json({
                message: 'Something went wrong. Please try again.',
            });
        }
    }
);

const start = async () => {
    for (const secretName of ['JWTSECRET', 'JWTREFRESHSECRET']) {
        if ((process.env[secretName] || '').length < 32) {
            throw new Error(
                `${secretName} must be set to a random value of at least 32 characters`
            );
        }
    }

    await Database.connect();
    const port = Number(process.env.PORT || 5000);
    const server = app.listen(port, () =>
        console.log(`Server running on port ${port}`)
    );
    const shutdown = () =>
        server.close(() => {
            void Database.disconnect().then(() => process.exit(0));
        });
    process.once('SIGTERM', shutdown);
    process.once('SIGINT', shutdown);
};

start().catch((error) => {
    console.error('Server startup failed:', error);
    process.exit(1);
});
