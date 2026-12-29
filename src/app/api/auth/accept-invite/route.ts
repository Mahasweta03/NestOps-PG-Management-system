import { NextRequest } from "next/server";
import { isUniqueViolation } from "@/db";
import { hashPassword } from "@/lib/auth";
import { acceptInvite, findInvite } from "@/lib/invites";
import { apiResponse, apiError } from "@/lib/utils";

const INVALID = "This invite is invalid or has expired. Ask the PG owner to send a new one.";

/** With only a token, says who the invite is for. With a name and password, creates the staff account. */
export async function POST(req: NextRequest) {
  try {
    const { token, name, phone, password } = await req.json();
    const invite = typeof token === "string" ? await findInvite(token) : null;
    if (!invite) return apiError(INVALID, 400);
    if (password === undefined) return apiResponse(invite);

    if (typeof name !== "string" || !name.trim()) return apiError("Name is required", 400);
    if (typeof password !== "string" || password.length < 6) return apiError("Password must be at least 6 characters", 400);
    const created = await acceptInvite({
      token,
      name: name.trim(),
      phone: typeof phone === "string" && phone.trim() ? phone.trim() : null,
      passwordHash: await hashPassword(password),
    });
    return created ? apiResponse({ email: invite.email }, 201) : apiError(INVALID, 400);
  } catch (err) {
    if (isUniqueViolation(err)) return apiError("This email already has an account. Please sign in instead.", 409);
    console.error("Accept invite error:", err);
    return apiError("Could not create the account", 500);
  }
}
