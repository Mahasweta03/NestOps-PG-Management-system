import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { kycDocuments, tenants, properties } from "@/db/schema";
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

    // Verify the doc belongs to owner's tenant
    const [doc] = await db.select().from(kycDocuments).where(eq(kycDocuments.id, id));
    if (!doc) return apiError("Document not found", 404);

    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, doc.tenantId));
    if (!tenant) return apiError("Tenant not found", 404);

    const [prop] = await db.select().from(properties)
      .where(eq(properties.id, tenant.propertyId || ""));
    if (!prop || prop.ownerId !== authUser.userId) return apiError("Forbidden", 403);

    const [updated] = await db.update(kycDocuments)
      .set({
        status: "verified",
        verifiedById: authUser.userId,
        verifiedAt: new Date(),
        rejectionReason: null,
        updatedAt: new Date(),
      })
      .where(eq(kycDocuments.id, id))
      .returning();

    await notifyTenant(doc.tenantId, { title: "KYC document verified", body: doc.fileName, link: "/tenant/kyc" });
    return apiResponse(updated);
  } catch (err) {
    console.error("KYC verify error:", err);
    return apiError("Failed to verify document", 500);
  }
}
