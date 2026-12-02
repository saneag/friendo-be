import { Request, Response } from 'express';
import { prisma } from '../../../db';
import { ICommand } from '../../../interfaces/IPost/Command/ICommand';
import { postInclude, postResponse } from '../../../utils/postResponse';
export class GetPost implements ICommand {
    public async execute(
        req: Request<Record<string, string>>,
        res: Response
    ): Promise<void> {
        try {
            const post = await prisma.post.findUnique({
                where: { id: req.params.postId },
                include: postInclude,
            });
            if (!post) {
                res.status(404).json({
                    message: 'We could not find that post.',
                });
                return;
            }
            res.status(200).json({
                message: 'Success.',
                post: postResponse(post),
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({
                message: 'The post could not be loaded. Please try again.',
            });
        }
    }
}
