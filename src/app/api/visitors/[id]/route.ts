import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { visitors, properties, tenants, users } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { createPass } from "@/lib/gate-pass";
import { staffProperty } from "@/lib/staff";
import { notifyTenant } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";
import { and, eq, inArray } from "@/db/query-builder";

/** Each new status and the ones it can follow, so a visitor is decided once and enters once. */
const ALLOWED_FROM: Record<string, string[]> = {
  approved: ["pending"],
  rejected: ["pending"],
  checked_in: ["approved"],
  checked_out: ["checked_in"],
  cancelled: ["pending", "approved"],
};
const CONFLICTS: Record<string, string> = {
  approved: "Visitor has already been approved or rejected",
  rejected: "Visitor has already been approved or rejected",
  checked_in: "Only an approved visitor who has not entered yet can be checked in",
  checked_out: "Only a visitor who is inside can be checked out",
  cancelled: "This visit can no longer be cancelled",
};
const NOTICES: Record<string, { title: string; body: string }> = {
  approved: { title: "Visitor approved", body: "gate pass is ready to share" },
  rejected: { title: "Visitor rejected", body: "visit was not approved" },
  checked_in: { title: "Visitor arrived", body: "has checked in at the gate" },
  checked_out: { title: "Visitor left", body: "has checked out at the gate" },
};

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const { id } = await params;
    const body = await req.json();
    const { status, notes } = body;

    if (status !== undefined && !Object.hasOwn(ALLOWED_FROM, status)) return apiError("Invalid visitor status", 400);

    const [visitor] = await db.select().from(visitors).where(eq(visitors.id, id));
    if (!visitor) return apiError("Visitor not found", 404);

    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    const isDecision = status === "approved" || status === "rejected";

    if (authUser.role === "tenant") {
      const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
      if (!myTenant || myTenant.id !== visitor.tenantId || status !== "cancelled") return apiError("Forbidden", 403);
      updateData.status = status;
    } else if (authUser.role === "owner" || authUser.role === "staff") {
      if (status === "cancelled") return apiError("Only the tenant can cancel a visit", 403);
      if (authUser.role === "owner") {
        const [property] = await db.select().from(properties).where(eq(properties.id, visitor.propertyId));
        if (!property || property.ownerId !== authUser.userId) return apiError("Forbidden", 403);
      } else if (visitor.propertyId !== await staffProperty(authUser.userId)) {
        return apiError("Forbidden", 403);
      }

      if (status) updateData.status = status;
      if (isDecision) {
        // approved_by_id references users(id), which covers both owners and staff.
        // Tokens outlive account changes, so confirm the approver still holds the role.
        const [approver] = await db.select().from(users).where(eq(users.id, authUser.userId));
        if (!approver || !approver.isActive || approver.role !== authUser.role) return apiError("Forbidden", 403);
        updateData.approvedById = authUser.userId;
      }
      if (status === "checked_in") {
        updateData.checkInTime = new Date();
      }
      if (status === "checked_out") {
        updateData.checkOutTime = new Date();
      }
      if (notes !== undefined) updateData.notes = notes;
    } else {
      return apiError("Forbidden", 403);
    }

    const [updated] = await db.update(visitors)
      .set(updateData as any)
      // Checked while updating, so of two simultaneous requests only one succeeds.
      .where(status ? and(eq(visitors.id, id), inArray(visitors.status, ALLOWED_FROM[status])) : eq(visitors.id, id))
      .returning();

    if (!updated) return apiError(CONFLICTS[status] || "Visitor not found", 409);
    // If this fails, the pass is created when the tenant opens it.
    if (status === "approved") await createPass(id).catch(err => console.error("Gate pass error:", err));
    const notice = NOTICES[status];
    if (notice) {
      const name = status === "approved" || status === "rejected" ? `${visitor.visitorName}'s` : visitor.visitorName;
      await notifyTenant(visitor.tenantId, { title: notice.title, body: `${name} ${notice.body}`, link: "/tenant/visitors" });
    }
    return apiResponse(updated);
  } catch (err) {
    console.error("Visitor PUT error:", err);
    return apiError("Failed to update visitor", 500);
  }
}
