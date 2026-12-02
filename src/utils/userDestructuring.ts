interface UserFields {
    id: string;
    firstName: string;
    lastName: string;
    email: string;
    avatarUrl?: string | null;
    description?: string | null;
    createdAt: Date;
    updatedAt: Date;
}

export const UserDestructuring = (user: UserFields) => {
    const {
        id,
        firstName,
        lastName,
        email,
        avatarUrl,
        description,
        createdAt,
        updatedAt,
    } = user;

    return {
        id,
        firstName,
        lastName,
        email,
        avatarUrl,
        description,
        createdAt,
        updatedAt,
    };
};
