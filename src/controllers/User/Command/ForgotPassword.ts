import { randomBytes } from 'crypto';
import { Request, Response } from 'express';

import { prisma } from '../../../db';

import { ICommand } from '../../../interfaces/IUser/Command/ICommand';
import { sendPasswordResetEmail } from '../../../utils/mailer';
import { hashToken } from '../../../utils/tokens';

export const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;

const GENERIC_MESSAGE =
    'If an account with this email exists, we sent a link to reset the password.';

export class ForgotPassword implements ICommand {
    public async execute(
        req: Request<Record<string, string>>,
        res: Response
    ): Promise<void> {
        try {
            const user = await prisma.user.findUnique({
                where: { email: req.body.email },
            });

            if (user) {
                const token = randomBytes(32).toString('hex');
                // Only the newest link works, so older emails cannot be reused.
                await prisma.$transaction([
                    prisma.passwordResetToken.deleteMany({
                        where: { userId: user.id },
                    }),
                    prisma.passwordResetToken.create({
                        data: {
                            userId: user.id,
                            tokenHash: hashToken(token),
                            expiresAt: new Date(
                                Date.now() + RESET_TOKEN_TTL_MS
                            ),
                        },
                    }),
                ]);

                // Not awaited, so response time does not reveal whether the email exists.
                sendPasswordResetEmail(
                    user.email,
                    user.firstName,
                    token,
                    RESET_TOKEN_TTL_MS / 60000
                ).catch((error) => console.error('Reset email failed:', error));
            }

            // The answer is the same for unknown emails, so accounts cannot be discovered.
            res.status(200).json({ message: GENERIC_MESSAGE });
        } catch (error) {
            console.error(error as Error);
            res.status(500).json({
                message: 'Something went wrong. Please try again.',
            });
        }
    }
}
