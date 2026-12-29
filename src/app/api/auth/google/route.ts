import { NextRequest } from "next/server";
import { execute, isUniqueViolation, mssql } from "@/db";
import { createAccount, findAccount, RegistrationClosed, session } from "@/lib/accounts";
import { generatePassword, hashPassword } from "@/lib/auth";
import { verifyGoogleCredential } from "@/lib/google";
import { apiResponse, apiError } from "@/lib/utils";

/** The client ID is public. Null means Google sign-in is switched off. */
export async function GET() {
  return apiResponse({ clientId: process.env.GOOGLE_CLIENT_ID || null });
}

/** Login sends no role and only accepts existing accounts. Register sends a role and only creates new ones. */
export async function POST(req: NextRequest) {
  try {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) return apiError("Google sign-in is not set up yet", 503);

    const { credential, role } = await req.json();
    const registering = role !== undefined;
    const google = typeof credential === "string" ? await verifyGoogleCredential(credential, clientId) : null;
    if (!google) return apiError("Google sign-in could not be verified", 401);

    let user = await findAccount("google_sub", google.sub);
    if (!user) {
      user = await findAccount("email", google.email);
      if (user && !registering) {
        // Google only vouches for who owns an address it hosts: Gmail or Google Workspace.
        const ownsEmail = google.email.toLowerCase().endsWith("@gmail.com") || Boolean(google.hd);
        if (!ownsEmail || user.google_sub) return apiError("This email already has an account. Sign in with your password.", 409);
        if (user.is_active) {
          await execute("UPDATE users SET google_sub = @sub, updated_at = GETDATE() WHERE id = @id AND google_sub IS NULL", {
            sub: { value: google.sub, type: mssql.NVarChar },
            id:  { value: user.id,    type: mssql.NVarChar },
          });
        }
      }
    }
    if (registering && user) return apiError("This email is already registered. Please sign in instead.", 409);
    if (user) return user.is_active ? apiResponse(session(user)) : apiError("Account is deactivated", 403);
    if (!registering) return apiError("No account found for this Google email. Please register first.", 404);

    return apiResponse(await createAccount({
      name: google.name || google.email.split("@")[0],
      email: google.email,
      role,
      googleSub: google.sub,
      // Nobody knows this password. "Forgot password" can replace it.
      passwordHash: await hashPassword(generatePassword(32)),
    }), 201);
  } catch (err) {
    if (err instanceof RegistrationClosed) return apiError(err.message, 403);
    if (isUniqueViolation(err)) return apiError("This account already exists. Please try again.", 409);
    console.error("Google sign-in error:", err);
    return apiError("Google sign-in failed", 500);
  }
}
