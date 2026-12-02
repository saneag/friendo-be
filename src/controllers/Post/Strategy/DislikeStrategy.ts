import { Request, Response } from 'express';
import { IStrategy } from '../../../interfaces/IPost/Strategy/IStrategy';
import { toggleReaction } from './toggleReaction';
export class DislikeStrategy implements IStrategy {
    public async performAction(
        req: Request<Record<string, string>>,
        res: Response
    ): Promise<void> {
        try {
            const found = await toggleReaction(
                req.params.postId,
                req.params.userId,
                'DISLIKE'
            );
            if (!found) {
                res.status(404).json({
                    message: 'We could not find that post.',
                });
                return;
            }
            res.status(200).json({ message: 'Success.' });
        } catch (error) {
            console.error(error);
            res.status(500).json({
                message: 'Your reaction could not be saved. Please try again.',
            });
        }
    }
}
