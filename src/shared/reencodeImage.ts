import { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import sharp, { type Sharp } from 'sharp';

import { safeUploadPath } from '../utils/uploads';

const MAX_PIXELS = 40_000_000;
const MAX_SIDE = 12_000;

const encoders: Record<string, (image: Sharp) => Sharp> = {
    'image/jpeg': (image) => image.jpeg({ quality: 90 }),
    'image/png': (image) => image.png(),
    'image/gif': (image) => image.gif(),
    'image/webp': (image) => image.webp({ quality: 90 }),
};

/**
 * Runs after the signature check: decodes the upload and writes it back as a fresh
 * image. This drops metadata and any bytes appended to or hidden inside the file, and
 * rejects files that do not decode or are unreasonably large.
 */
export async function reencodeImage(
    req: Request,
    res: Response,
    next: NextFunction
) {
    const file = (req as Request & { file?: Express.Multer.File }).file;
    if (!file) {
        next();
        return;
    }

    const filePath = safeUploadPath(file.path);
    const temporaryPath = `${filePath}.clean`;
    try {
        const source = sharp(filePath, {
            animated:
                file.mimetype === 'image/gif' || file.mimetype === 'image/webp',
            limitInputPixels: MAX_PIXELS,
            failOn: 'error',
        });
        const { width = 0, height = 0 } = await source.metadata();
        if (!width || !height || width > MAX_SIDE || height > MAX_SIDE) {
            throw new Error('Unsupported image size');
        }
        await encoders[file.mimetype](source.rotate()).toFile(temporaryPath);
        await fs.promises.rename(temporaryPath, filePath);
        next();
    } catch {
        await Promise.all([
            fs.promises.rm(filePath, { force: true }),
            fs.promises.rm(temporaryPath, { force: true }),
        ]);
        res.status(400).json({
            message:
                'That image could not be processed. Choose a different JPEG, PNG, GIF or WebP image.',
        });
    }
}
