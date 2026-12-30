import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { rentPayments, tenants, properties } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { notifyTenant } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";
import { eq } from "@/db/query-builder";

export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const { id } = await params;
    const body = await req.json();
    const { status, paidDate, paymentMethod, notes } = body;

    const [existing] = await db.select().from(rentPayments).where(eq(rentPayments.id, id));
    if (!existing) return apiError("Payment not found", 404);

    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, existing.tenantId));
    const [property] = tenant?.propertyId
      ? await db.select().from(properties).where(eq(properties.id, tenant.propertyId))
      : [];
    if (!tenant || !property || property.ownerId !== authUser.userId) return apiError("Forbidden", 403);

    const [payment] = await db.update(rentPayments)
      .set({
        status,
        paidDate: paidDate ? new Date(paidDate) : null,
        paymentMethod: paymentMethod || null,
        notes: notes || null,
        updatedAt: new Date(),
      })
      .where(eq(rentPayments.id, id))
      .returning();

    if (!payment) return apiError("Payment not found", 404);
    if (status === "paid" && existing.status !== "paid") {
      await notifyTenant(existing.tenantId, { title: "Rent received", body: `Your rent of ₹${Number(existing.amount).toLocaleString("en-IN")} was marked as paid.`, link: "/tenant/rent" });
    }
    return apiResponse(payment);
  } catch (err) {
    console.error("Rent PUT error:", err);
    return apiError("Failed to update rent", 500);
  }
}
