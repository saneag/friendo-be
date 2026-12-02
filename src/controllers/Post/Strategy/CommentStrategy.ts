import { Request, Response } from 'express';
import { prisma } from '../../../db';
import { creatorSelect } from '../../../utils/postResponse';
import { isPlainText } from '../../../utils/validation';
import { IStrategy } from '../../../interfaces/IPost/Strategy/IStrategy';
export class CommentStrategy implements IStrategy {
    public async performAction(
        req: Request<Record<string, string>>,
        res: Response
    ): Promise<void> {
        try {
            const content = req.body.content;
            if (
                typeof content !== 'string' ||
                content.trim().length < 1 ||
                content.trim().length > 500 ||
                !isPlainText(content)
            ) {
                res.status(400).json({
                    message:
                        'A comment must be between 1 and 500 characters long and cannot contain HTML code.',
                });
                return;
            }
            const user = await prisma.user.findUnique({
                where: { id: req.params.userId },
            });
            if (!user) {
                res.status(401).json({
                    message: 'Please sign in to continue.',
                });
                return;
            }
            const post = await prisma.post.findUnique({
                where: { id: req.params.postId },
                select: { id: true },
            });
            if (!post) {
                res.status(404).json({
                    message: 'We could not find that post.',
                });
                return;
            }
            const comment = await prisma.comment.create({
                data: {
                    postId: post.id,
                    creatorId: user.id,
                    content: content.trim(),
                },
                include: { creator: { select: creatorSelect } },
            });
            res.status(200).json({
                message: 'Comment added successfully.',
                comment,
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({
                message: 'The comment could not be sent. Please try again.',
            });
        }
    }
}
