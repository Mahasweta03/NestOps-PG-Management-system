import { NextRequest } from "next/server";
import { isUniqueViolation } from "@/db";
import { hashPassword, passwordProblem } from "@/lib/auth";
import { acceptInvite, findInvite } from "@/lib/invites";
import { notifyUser } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";

const INVALID = "This invite is invalid or has expired. Ask the PG owner to send a new one.";

/** With only a token, says who the invite is for. With a name and password, creates the account. */
export async function POST(req: NextRequest) {
  try {
    const { token, name, phone, password } = await req.json();
    const invite = typeof token === "string" ? await findInvite(token) : null;
    if (!invite) return apiError(INVALID, 400);
    if (password === undefined) return apiResponse(invite);

    if (typeof name !== "string" || !name.trim() || name.trim().length > 255) return apiError("Name is required", 400);
    if (typeof phone === "string" && phone.trim().length > 50) return apiError("Phone is too long", 400);
    const problem = passwordProblem(password);
    if (problem) return apiError(problem, 400);
    const created = await acceptInvite({
      token,
      name: name.trim(),
      phone: typeof phone === "string" && phone.trim() ? phone.trim() : null,
      passwordHash: await hashPassword(password),
    });
    if (!created) return apiError(INVALID, 400);
    if (created.role === "tenant") {
      await notifyUser(created.ownerId, {
        title: "Tenant joined",
        body: `${name.trim()} accepted your invite.${created.bedTaken ? " The bed you chose is no longer available, so please choose another." : ""}`,
        link: "/owner/tenants",
      });
    }
    return apiResponse({ email: invite.email, role: created.role }, 201);
  } catch (err) {
    if (isUniqueViolation(err)) return apiError("This email already has an account. Please sign in instead.", 409);
    console.error("Accept invite error:", err);
    return apiError("Could not create the account", 500);
  }
}
