// withAdmin() wraps an edge function handler with:
// 1. OPTIONS preflight → corsResponse()
// 2. requireAdmin() → returns error Response on auth failure
// 3. try/catch → logs error, returns generic 500

import { corsResponse } from "./cors.ts";
import { requireAdmin } from "./auth.ts";
import { internalError } from "./errors.ts";

export type AdminHandler = (
  req: Request,
  user: Record<string, unknown>,
) => Promise<Response>;

export function withAdmin(
  handler: AdminHandler,
): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    if (req.method === "OPTIONS") {
      return corsResponse();
    }

    const { user, error } = await requireAdmin(req);
    if (error) return error;

    try {
      return await handler(req, user!);
    } catch (err) {
      return internalError(err);
    }
  };
}
