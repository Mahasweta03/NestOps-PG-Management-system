import { NextRequest } from "next/server";
import { isUniqueViolation } from "@/db";
import { createOwner, INVITE_ONLY, ownerExists, RegistrationClosed } from "@/lib/accounts";
import { hashPassword, passwordProblem } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";

/** Tells the Register page whether this is a new system that still needs its owner. */
export async function GET() {
  try {
    return apiResponse({ ownerSetup: !(await ownerExists()) });
  } catch (err) {
    console.error("Register GET error:", err);
    return apiError("Failed to load sign-up options", 500);
  }
}

/** Creates the first owner. After that, everyone joins through an invite. */
export async function POST(req: NextRequest) {
  try {
    // Checked first, so the answer never depends on whether an email has an account.
    if (await ownerExists()) return apiError(INVITE_ONLY, 403);

    const { name, email, phone, password } = await req.json();
    if (typeof name !== "string" || !name.trim() || typeof email !== "string" || !email.trim()) {
      return apiError("Name and email are required", 400);
    }
    const problem = passwordProblem(password);
    if (problem) return apiError(problem, 400);
    return apiResponse(await createOwner({
      name: name.trim(),
      email: email.trim(),
      phone: typeof phone === "string" ? phone.trim() : null,
      passwordHash: await hashPassword(password),
    }), 201);
  } catch (err) {
    if (err instanceof RegistrationClosed) return apiError(err.message, 403);
    if (isUniqueViolation(err)) return apiError("Email already registered", 409);
    console.error("Register error:", err);
    return apiError("Registration failed", 500);
  }
}
