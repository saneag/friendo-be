import { Request, Response } from 'express';

import { prisma } from '../../../db';

import { ICommand } from '../../../interfaces/IPost/Command/ICommand';

import { PostBuilder } from '../Builder/PostBuilder';
import { postInclude, postResponse } from '../../../utils/postResponse';
import { validPost } from '../../../utils/validation';
import { preparePostContent } from '../../../utils/postContent';

export class CreatePost implements ICommand {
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

            const { title, content } = req.body;

            if (!title || !content) {
                res.status(400).json({
                    message: 'Enter a title and content for your post.',
                });
                return;
            }

            const storedContent = preparePostContent(content);

            if (
                storedContent === null ||
                !validPost({ title, image: req.body.image })
            ) {
                res.status(400).json({
                    message: 'Check the post title and content and try again.',
                });
                return;
            }
            const postBuilder = new PostBuilder();

            const post = postBuilder
                .setCreator(user)
                .setTitle(title.trim())
                .setContent(storedContent);

            const { creator: _creator, ...data } = post.buildSimplePost();
            const created = await prisma.post.create({
                data: {
                    ...data,
                    creatorId: user.id,
                },
                include: postInclude,
            });

            res.status(201).json({
                message: 'Post created successfully.',
                post: postResponse(created),
            });
        } catch (error) {
            console.error(error);
            res.status(500).json({
                message: 'The post could not be created. Please try again.',
            });
        }
    }
}
