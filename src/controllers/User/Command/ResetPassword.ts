import { Request, Response } from 'express';

import { prisma } from '../../../db';

import { ICommand } from '../../../interfaces/IUser/Command/ICommand';
import { hashPassword } from '../../../utils/PasswordHashFacade';
import { hashToken } from '../../../utils/tokens';

export class ResetPassword implements ICommand {
    public async execute(
        req: Request<Record<string, string>>,
        res: Response
    ): Promise<void> {
        try {
            const { token, password } = req.body;
            const passwordHash = await hashPassword(password);

            const done = await prisma.$transaction(async (tx) => {
                const record = await tx.passwordResetToken.findUnique({
                    where: { tokenHash: hashToken(token) },
                });
                if (!record || record.expiresAt <= new Date()) return false;

                // Deleting the token is the claim: only one request can consume it.
                const { count } = await tx.passwordResetToken.deleteMany({
                    where: { id: record.id },
                });
                if (count !== 1) return false;

                await tx.user.update({
                    where: { id: record.userId },
                    data: { passwordHash },
                });
                await tx.passwordResetToken.deleteMany({
                    where: { userId: record.userId },
                });
                // A reset signs the account out everywhere, in case someone else had access.
                await tx.session.deleteMany({
                    where: { userId: record.userId },
                });
                return true;
            });

            if (!done) {
                res.status(400).json({
                    message:
                        'This reset link is invalid or has expired. Please request a new one.',
                });
                return;
            }

            res.status(200).json({ message: 'Your password has been reset.' });
        } catch (error) {
            console.error(error as Error);
            res.status(500).json({
                message: 'Something went wrong. Please try again.',
            });
        }
    }
}
