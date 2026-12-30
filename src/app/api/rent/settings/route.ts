import { NextRequest } from "next/server";
import { execute, query, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    const [settings] = await query<{ autoRent: boolean; dueDay: number }>(
      "SELECT auto_rent AS autoRent, rent_due_day AS dueDay FROM owners WHERE user_id = @id",
      { id: { value: authUser.userId, type: mssql.NVarChar } }
    );
    return settings ? apiResponse(settings) : apiError("User not found", 404);
  } catch (err) {
    console.error("Rent settings GET error:", err);
    return apiError("Failed to load rent settings", 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    const { autoRent, dueDay } = await req.json();
    if (typeof autoRent !== "boolean" || !Number.isInteger(dueDay) || dueDay < 1 || dueDay > 28) {
      return apiError("Choose a due day from 1 to 28", 400);
    }
    await execute("UPDATE owners SET auto_rent = @autoRent, rent_due_day = @dueDay, updated_at = GETDATE() WHERE user_id = @id", {
      id:       { value: authUser.userId, type: mssql.NVarChar },
      autoRent: { value: autoRent,        type: mssql.Bit },
      dueDay:   { value: dueDay,          type: mssql.Int },
    });
    return apiResponse({ autoRent, dueDay });
  } catch (err) {
    console.error("Rent settings PUT error:", err);
    return apiError("Failed to save rent settings", 500);
  }
}
