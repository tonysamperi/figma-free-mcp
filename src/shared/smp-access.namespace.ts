export namespace SmpAccess {
    export const ROLES = {
        READ_ONLY: "R",
        READ_WRITE: "RW"
    } as const;

    export type Role = typeof ROLES[keyof typeof ROLES];
}