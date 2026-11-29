import { loginValidation } from './auth/authMiddleware';
import { registerValidation } from './auth/authMiddleware';
import {
    forgotPasswordValidation,
    resetPasswordValidation,
} from './auth/authMiddleware';
import checkAuth from './auth/checkAuth';

export { default as validateErrors } from './validateErrors';
export {
    loginValidation,
    registerValidation,
    forgotPasswordValidation,
    resetPasswordValidation,
};
export { checkAuth };
