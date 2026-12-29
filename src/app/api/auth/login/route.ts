import { NextRequest } from "next/server";
import { query, mssql } from "@/db";
import { comparePassword, signToken } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import type { AuthUser, User } from "@/db/schema";

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const { email, password } = body;

    if (!email || !password) {
      return apiError("Email and password are required", 400);
    }

    const user = await query<AuthUser>(
      `SELECT TOP 1 u.*, COALESCE(o.name, t.name, s.name) AS name,
        COALESCE(o.phone, t.phone, s.phone) AS phone
       FROM users u
       LEFT JOIN owners o ON o.user_id = u.id
       LEFT JOIN tenants t ON t.user_id = u.id
       LEFT JOIN staff s ON s.user_id = u.id
       WHERE u.email = @email`,
      { email: { value: email, type: mssql.NVarChar } }
    ).then(r => r[0] ?? null);

    if (!user) return apiError("Invalid credentials", 401);
    if (!user.is_active) return apiError("Account is deactivated", 403);

    const valid = await comparePassword(password, user.password_hash);
    if (!valid) return apiError("Invalid credentials", 401);

    const token = signToken({
      userId: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
    });

    return apiResponse({
      token,
      user: { id: user.id, name: user.name, email: user.email, role: user.role, phone: user.phone },
    });
  } catch (err) {
    console.error("Login error:", err);
    return apiError("Login failed", 500);
  }
}
