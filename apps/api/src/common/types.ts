export interface AuthenticatedUser {
  id: string;
  email: string | null;
  phone: string | null;
  userMetadata: Record<string, unknown>;
  appMetadata: Record<string, unknown>;
}

export interface RequestWithUser extends Request {
  user?: AuthenticatedUser;
}
