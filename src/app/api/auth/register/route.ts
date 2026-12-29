import { NextRequest } from "next/server";
import { isUniqueViolation } from "@/db";
import { createAccount, findAccount, ownerExists, RegistrationClosed } from "@/lib/accounts";
import { hashPassword } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";

/** Tells the Register page whether to offer owner sign-up. */
export async function GET() {
  try {
    return apiResponse({ ownerSetup: !(await ownerExists()) });
  } catch (err) {
    console.error("Register GET error:", err);
    return apiError("Failed to load sign-up options", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const { name, email, phone, password, role } = await req.json();

    if (!name || !email || !password || !role) {
      return apiError("Name, email, password, and role are required", 400);
    }
    if (typeof password !== "string" || password.length < 6) return apiError("Password must be at least 6 characters", 400);
    if (await findAccount("email", email)) return apiError("Email already registered", 409);

    return apiResponse(await createAccount({ name, email, phone, role, passwordHash: await hashPassword(password) }), 201);
  } catch (err) {
    if (err instanceof RegistrationClosed) return apiError(err.message, 403);
    if (isUniqueViolation(err)) return apiError("Email already registered", 409);
    console.error("Register error:", err);
    return apiError("Registration failed", 500);
  }
}
