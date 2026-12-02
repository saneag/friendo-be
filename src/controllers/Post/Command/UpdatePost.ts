import { Request, Response } from 'express';

import { prisma } from '../../../db';
import { ICommand } from '../../../interfaces/IPost/Command/ICommand';
import { validPost } from '../../../utils/validation';
import { preparePostContent } from '../../../utils/postContent';
import { uploadExists } from '../../../utils/uploads';

export class UpdatePost implements ICommand {
    public async execute(
        req: Request<Record<string, string>>,
        res: Response
    ): Promise<void> {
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

            const updates: {
                title?: string;
                content?: string;
                image?: string;
                updatedAt: Date;
            } = {
                updatedAt: new Date(),
            };
            const { title, content, image } = req.body;
            if (title !== undefined) updates.title = title;
            if (content !== undefined) {
                const storedContent = preparePostContent(content);
                if (storedContent === null) {
                    res.status(400).json({
                        message:
                            'Check the post title and content and try again.',
                    });
                    return;
                }
                updates.content = storedContent;
            }
            if (image !== undefined) updates.image = image;

            if (!validPost(updates, true)) {
                res.status(400).json({
                    message: 'Check the post title and content and try again.',
                });
                return;
            }

            if (updates.image) {
                const current = await prisma.post.findFirst({
                    where: { id: req.params.postId, creatorId: user.id },
                    select: { image: true },
                });
                // An unchanged legacy image stays valid; a new one must exist.
                if (
                    current?.image !== updates.image &&
                    !uploadExists(updates.image, 'postImage')
                ) {
                    res.status(400).json({
                        message:
                            'Check the post title and content and try again.',
                    });
                    return;
                }
            }
            if (updates.title) updates.title = updates.title.trim();
            const post = await prisma.post.updateMany({
                where: { id: req.params.postId, creatorId: user.id },
                data: updates,
            });

            if (!post.count) {
                const exists = await prisma.post.findUnique({
                    where: { id: req.params.postId },
                    select: { id: true },
                });
                res.status(exists ? 403 : 404).json({
                    message: exists
                        ? 'You can only change your own posts.'
                        : 'We could not find that post.',
                });
                return;
            }

            res.status(200).json({ message: 'Post updated successfully.' });
        } catch (error) {
            console.error(error);
            res.status(500).json({
                message: 'The post could not be saved. Please try again.',
            });
        }
    }
}
