import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { visitors, properties, users } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { staffProperty } from "@/lib/staff";
import { notifyTenant } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";
import { and, eq } from "@/db/query-builder";

const VISITOR_STATUSES = ["pending", "approved", "rejected", "checked_in", "checked_out"];

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const { id } = await params;
    const body = await req.json();
    const { status, notes } = body;

    if (status && !VISITOR_STATUSES.includes(status)) return apiError("Invalid visitor status", 400);

    const [visitor] = await db.select().from(visitors).where(eq(visitors.id, id));
    if (!visitor) return apiError("Visitor not found", 404);

    const updateData: Record<string, unknown> = { updatedAt: new Date() };
    const isDecision = status === "approved" || status === "rejected";

    if (authUser.role === "owner" || authUser.role === "staff") {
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
      // Only a pending visitor can be decided, so the first approver is never overwritten.
      .where(isDecision ? and(eq(visitors.id, id), eq(visitors.status, "pending")) : eq(visitors.id, id))
      .returning();

    if (!updated) return apiError("Visitor has already been approved or rejected", 409);
    if (status && status !== visitor.status && status !== "pending") {
      await notifyTenant(visitor.tenantId, { title: `Visitor ${status.replace("_", " ")}`, body: visitor.visitorName, link: "/tenant/visitors" });
    }
    return apiResponse(updated);
  } catch (err) {
    console.error("Visitor PUT error:", err);
    return apiError("Failed to update visitor", 500);
  }
}
