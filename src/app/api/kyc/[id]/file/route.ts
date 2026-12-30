import { NextRequest } from "next/server";
import { readFile } from "fs/promises";
import path from "path";
import { db, eq } from "@/db/query-builder";
import { kycDocuments, tenants, properties } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { apiError } from "@/lib/utils";

/** Returns the document itself, to its tenant or to the owner of the tenant's property. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const { id } = await params;
    const [doc] = await db.select().from(kycDocuments).where(eq(kycDocuments.id, id));
    if (!doc) return apiError("Document not found", 404);

    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, doc.tenantId));
    let allowed = false;
    if (authUser.role === "tenant") {
      allowed = tenant?.userId === authUser.userId;
    } else if (authUser.role === "owner" && tenant?.propertyId) {
      const [property] = await db.select().from(properties).where(eq(properties.id, tenant.propertyId));
      allowed = property?.ownerId === authUser.userId;
    }
    if (!allowed) return apiError("Forbidden", 403);

    const root = path.join(process.cwd(), "storage", "uploads", "kyc");
    const file = path.join(process.cwd(), "storage", doc.storagePath);
    if (!file.startsWith(root + path.sep)) return apiError("Document file not found", 404);

    let bytes: Buffer;
    try {
      bytes = await readFile(file);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code === "ENOENT") return apiError("Document file not found", 404);
      throw err;
    }
    return new Response(new Uint8Array(bytes), {
      headers: {
        "Content-Type": doc.mimeType,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, no-store",
      },
    });
  } catch (err) {
    console.error("KYC file GET error:", err);
    return apiError("Failed to open document", 500);
  }
}
