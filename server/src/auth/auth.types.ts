export interface AuthenticatedUser {
  id: string;
  email: string;
}

export type AuthDomainErrorCode = "EMAIL_TAKEN" | "INVALID_CREDENTIALS";

export class AuthDomainError extends Error {
  constructor(readonly code: AuthDomainErrorCode) {
    super(code);
    this.name = "AuthDomainError";
  }
}
