import type {
  AuthenticatedUser
} from "../modules/identity/types/auth.types.js";

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedUser;
    }
  }
}

export {};