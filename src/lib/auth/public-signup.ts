import "server-only";
// Public account creation requires a separately approved program.
export function isPublicSignupEnabled(): boolean { return false; }
