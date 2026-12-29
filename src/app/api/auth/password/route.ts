import { NextRequest } from "next/server";
import { query, execute, mssql } from "@/db";
import { comparePassword, getAuthUser, hashPassword } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import type { User } from "@/db/schema";

export async function PUT(req: NextRequest) {
  try {
    const authUser = getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const { currentPassword, newPassword } = await req.json();
    if (typeof currentPassword !== "string" || typeof newPassword !== "string" || !currentPassword || !newPassword) {
      return apiError("Current and new password are required", 400);
    }
    if (newPassword.length < 6) return apiError("Password must be at least 6 characters", 400);

    const id = { value: authUser.userId, type: mssql.NVarChar };
    const [user] = await query<User>("SELECT TOP 1 * FROM users WHERE id = @id AND is_active = 1", { id });
    if (!user) return apiError("User not found", 404);
    if (!(await comparePassword(currentPassword, user.password_hash))) {
      return apiError("Current password is incorrect", 400);
    }

    await execute(
      "UPDATE users SET password_hash = @passwordHash, updated_at = GETDATE() WHERE id = @id",
      { id, passwordHash: { value: await hashPassword(newPassword), type: mssql.NVarChar } }
    );
    return apiResponse({ message: "Password changed" });
  } catch (err) {
    console.error("Password PUT error:", err);
    return apiError("Failed to change password", 500);
  }
}
