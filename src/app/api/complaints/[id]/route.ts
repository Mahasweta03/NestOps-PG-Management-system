import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { complaints, tenants, properties } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { notifyTenant } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";
import { eq } from "@/db/query-builder";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const { id } = await params;
    const body = await req.json();

    const [comp] = await db.select().from(complaints).where(eq(complaints.id, id));
    if (!comp) return apiError("Complaint not found", 404);

    if (authUser.role === "owner") {
      const [property] = await db.select().from(properties).where(eq(properties.id, comp.propertyId));
      if (!property || property.ownerId !== authUser.userId) return apiError("Forbidden", 403);

      const { status, assignedToId, resolutionNotes } = body;
      const updateData: Record<string, unknown> = { updatedAt: new Date() };
      if (status) updateData.status = status;
      if (assignedToId !== undefined) updateData.assignedToId = assignedToId;
      if (resolutionNotes !== undefined) updateData.resolutionNotes = resolutionNotes;
      if (status === "resolved") updateData.resolvedAt = new Date();

      const [updated] = await db.update(complaints)
        .set(updateData as any)
        .where(eq(complaints.id, id))
        .returning();
      if (status && status !== comp.status) {
        await notifyTenant(comp.tenantId, { title: `Complaint ${status.replace("_", " ")}`, body: comp.title, link: "/tenant/complaints" });
      }
      return apiResponse(updated);
    }

    if (authUser.role === "tenant") {
      const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
      if (!myTenant || comp.tenantId !== myTenant.id) return apiError("Forbidden", 403);

      const { status } = body;
      if (status && !["closed"].includes(status)) return apiError("Tenants can only close complaints", 400);

      const [updated] = await db.update(complaints)
        .set({ status, updatedAt: new Date() } as any)
        .where(eq(complaints.id, id))
        .returning();
      return apiResponse(updated);
    }

    return apiError("Forbidden", 403);
  } catch (err) {
    console.error("Complaint PUT error:", err);
    return apiError("Failed to update complaint", 500);
  }
}
