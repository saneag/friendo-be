import { Request, Response } from 'express';
import { strategies } from './index';
import { IStrategy } from '../../../interfaces/IPost/Strategy/IStrategy';
import { prisma } from '../../../db';

export class ReactStrategyContext {
    public async performAction(
        req: Request<Record<string, string>>,
        res: Response
    ): Promise<void> {
        const { reactionType } = req.params;
        let strategy: IStrategy;

        switch (reactionType) {
            case 'like':
                strategy = new strategies.like();
                break;
            case 'dislike':
                strategy = new strategies.dislike();
                break;
            case 'comment':
                strategy = new strategies.comment();
                break;
            default:
                res.status(400).json({
                    message: 'That reaction is not supported.',
                });
                return;
        }

        try {
            const user = await prisma.user.findUnique({
                where: { id: req.params.userId },
            });
            if (!user) {
                res.status(401).json({
                    message: 'Please sign in to continue.',
                });
                return;
            }
            await strategy.performAction(req, res);
        } catch (error) {
            console.error(error);
            res.status(500).json({
                message: 'Your reaction could not be saved. Please try again.',
            });
        }
    }
}
