import { body } from 'express-validator';

export const loginValidation = [
    body('email', 'Enter a valid email address.').isEmail(),
    body('password', 'Enter your password.').isString().notEmpty(),
    body('password', 'Your password is too long.').custom(
        (value: unknown) =>
            typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= 72
    ),
];

export const forgotPasswordValidation = [
    body('email', 'Enter a valid email address.').isEmail(),
];

export const resetPasswordValidation = [
    body('token', 'This reset link is invalid.')
        .isString()
        .matches(/^[0-9a-f]{64}$/),
    body(
        'password',
        'Your password must contain at least 6 characters.'
    ).isLength({
        min: 6,
    }),
    body('password', 'Your password is too long.').custom(
        (value: unknown) =>
            typeof value === 'string' && Buffer.byteLength(value, 'utf8') <= 72
    ),
];

export const registerValidation = [
    body('email', 'Enter a valid email address.').isEmail(),
    body(
        'password',
        'Your password must contain at least 6 characters.'
    ).isLength({
        min: 6,
    }),
    body('password', 'Your password is too long.').custom(
        (value: string) => Buffer.byteLength(value, 'utf8') <= 72
    ),
    body('firstName')
        .trim()
        .matches(/^[a-zA-Z0-9]{3,20}$/)
        .withMessage(
            'First name can only use letters and numbers (3-20 characters).'
        ),
    body('lastName')
        .trim()
        .matches(/^[a-zA-Z0-9]{3,20}$/)
        .withMessage(
            'Last name can only use letters and numbers (3-20 characters).'
        ),
    body(
        'firstName',
        'First name must contain at least 3 characters.'
    ).isLength({
        min: 3,
    }),
    body('lastName', 'Last name must contain at least 3 characters.').isLength({
        min: 3,
    }),
];
