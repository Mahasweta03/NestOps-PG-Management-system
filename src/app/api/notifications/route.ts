import { NextRequest } from "next/server";
import { execute, query, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    const id = { value: authUser.userId, type: mssql.NVarChar };
    const [{ unread }] = await query<{ unread: number }>(
      "SELECT COUNT(*) AS unread FROM notifications WHERE user_id = @id AND read_at IS NULL", { id }
    );
    const items = await query(
      `SELECT TOP 20 id, title, body, link, created_at AS createdAt, CAST(CASE WHEN read_at IS NULL THEN 0 ELSE 1 END AS BIT) AS isRead
       FROM notifications WHERE user_id = @id ORDER BY created_at DESC`, { id }
    );
    return apiResponse({ unread, items });
  } catch (err) {
    console.error("Notifications GET error:", err);
    return apiError("Failed to load notifications", 500);
  }
}

/** Marks all of the user's notifications as read. */
export async function PUT(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    await execute("UPDATE notifications SET read_at = SYSUTCDATETIME() WHERE user_id = @id AND read_at IS NULL", {
      id: { value: authUser.userId, type: mssql.NVarChar },
    });
    return apiResponse({ unread: 0 });
  } catch (err) {
    console.error("Notifications PUT error:", err);
    return apiError("Failed to update notifications", 500);
  }
}
