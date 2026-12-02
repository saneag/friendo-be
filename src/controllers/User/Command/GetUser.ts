import { Request, Response } from 'express';

import { prisma } from '../../../db';

import { ICommand } from '../../../interfaces/IUser/Command/ICommand';
import { UserDestructuring } from '../../../utils/userDestructuring';

export class GetUser implements ICommand {
    public async execute(
        req: Request<Record<string, string>>,
        res: Response
    ): Promise<void> {
        try {
            const user = await prisma.user.findUnique({
                where: { id: req.params.userId },
            });

            if (!user) {
                res.status(404).json({
                    message: 'We could not find that user.',
                });
                return;
            }

            const destructuredUser = UserDestructuring(user);

            res.status(200).json({
                id: destructuredUser.id,
                firstName: destructuredUser.firstName,
                lastName: destructuredUser.lastName,
                email: destructuredUser.email,
                avatarUrl: destructuredUser.avatarUrl,
                description: destructuredUser.description,
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({
                message: 'Something went wrong. Please try again.',
            });
        }
    }
}
