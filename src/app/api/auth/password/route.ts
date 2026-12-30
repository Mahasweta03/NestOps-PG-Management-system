import { NextRequest } from "next/server";
import { query, execute, mssql } from "@/db";
import { findAccount, session } from "@/lib/accounts";
import { comparePassword, getAuthUser, hashPassword, passwordProblem } from "@/lib/auth";
import { allow, giveBack, TOO_MANY } from "@/lib/rate-limit";
import { apiResponse, apiError } from "@/lib/utils";
import type { User } from "@/db/schema";

export async function PUT(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const { currentPassword, newPassword } = await req.json();
    if (typeof currentPassword !== "string" || typeof newPassword !== "string" || !currentPassword || !newPassword) {
      return apiError("Current and new password are required", 400);
    }
    const problem = passwordProblem(newPassword);
    if (problem) return apiError(problem, 400);
    const limit = `password:${authUser.userId}`;
    if (!allow([{ key: limit, max: 5, minutes: 15 }])) return apiError(TOO_MANY, 429);

    const id = { value: authUser.userId, type: mssql.NVarChar };
    const [user] = await query<User>("SELECT TOP 1 * FROM users WHERE id = @id AND is_active = 1", { id });
    if (!user) return apiError("User not found", 404);
    if (!(await comparePassword(currentPassword, user.password_hash))) {
      return apiError("Current password is incorrect", 400);
    }
    giveBack(limit);

    await execute(
      "UPDATE users SET password_hash = @passwordHash, session_version += 1, updated_at = GETDATE() WHERE id = @id",
      { id, passwordHash: { value: await hashPassword(newPassword), type: mssql.NVarChar } }
    );
    // Everyone else signed in to this account is now signed out. This browser gets a new session.
    return apiResponse({ token: session((await findAccount("id", authUser.userId))!).token });
  } catch (err) {
    console.error("Password PUT error:", err);
    return apiError("Failed to change password", 500);
  }
}
