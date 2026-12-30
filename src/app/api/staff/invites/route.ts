import { NextRequest } from "next/server";
import { getAuthUser } from "@/lib/auth";
import { cancelInvite, pendingInvites } from "@/lib/invites";
import { apiResponse, apiError } from "@/lib/utils";

/** Invites the owner's staff have not accepted yet. */
export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    return apiResponse(await pendingInvites(authUser.userId, "staff"));
  } catch (err) {
    console.error("Staff invites GET error:", err);
    return apiError("Failed to load invites", 500);
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);
    const id = new URL(req.url).searchParams.get("id") ?? "";
    return await cancelInvite(id, authUser.userId, "staff") ? apiResponse({}) : apiError("Invite not found", 404);
  } catch (err) {
    console.error("Staff invites DELETE error:", err);
    return apiError("Failed to cancel the invite", 500);
  }
}
