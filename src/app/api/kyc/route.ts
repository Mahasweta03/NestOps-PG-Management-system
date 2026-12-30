import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { kycDocuments, tenants, users, properties } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { notifyOwner } from "@/lib/notify";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, and, inArray } from "@/db/query-builder";
import { allow } from "@/lib/rate-limit";
import { writeFile, mkdir, unlink } from "fs/promises";
import path from "path";

const EXTENSIONS = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" };
const DOC_TYPES = ["government_id", "pan", "address_proof", "photograph"];
const MAX_SIZE = 5 * 1024 * 1024; // 5MB

/** The real file type, from its first bytes. The name and type the browser sends can be anything. */
function fileType(bytes: Buffer): keyof typeof EXTENSIONS | null {
  if (bytes.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return "image/jpeg";
  if (bytes.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  return bytes.subarray(0, 5).toString("latin1") === "%PDF-" ? "application/pdf" : null;
}

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    const url = new URL(req.url);
    const tenantId = url.searchParams.get("tenantId");

    if (authUser.role === "tenant") {
      const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
      if (!myTenant) return apiError("Tenant not found", 404);

      const docs = await db.select().from(kycDocuments).where(eq(kycDocuments.tenantId, myTenant.id));
      return apiResponse(docs);
    }

    if (authUser.role === "owner") {
      const ownerProps = await db.select({ id: properties.id }).from(properties)
        .where(eq(properties.ownerId, authUser.userId));
      const propIds = ownerProps.map(p => p.id);

      if (tenantId) {
        // Verify tenant belongs to owner's property
        const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
        if (!tenant || (tenant.propertyId && !propIds.includes(tenant.propertyId))) {
          return apiError("Forbidden", 403);
        }
        const docs = await db.select().from(kycDocuments).where(eq(kycDocuments.tenantId, tenantId));
        return apiResponse(docs);
      }

      // Get all KYC docs for owner's tenants
      const ownerTenants = await db.select({ id: tenants.id }).from(tenants)
        .where(propIds.length > 0 ? inArray(tenants.propertyId, propIds) : eq(tenants.propertyId, ""));

      if (ownerTenants.length === 0) return apiResponse([]);
      const tenantIds = ownerTenants.map(t => t.id);

      const docs = await db.select({
        doc: kycDocuments,
        tenantUser: { name: tenants.name, email: users.email },
        tenantInfo: { propertyId: tenants.propertyId, roomId: tenants.roomId },
      }).from(kycDocuments)
        .leftJoin(tenants, eq(kycDocuments.tenantId, tenants.id))
        .leftJoin(users, eq(tenants.userId, users.id))
        .where(inArray(kycDocuments.tenantId, tenantIds));

      return apiResponse(docs.map(d => ({ ...d.doc, tenantUser: d.tenantUser, tenantInfo: d.tenantInfo })));
    }

    return apiError("Forbidden", 403);
  } catch (err) {
    console.error("KYC GET error:", err);
    return apiError("Failed to fetch KYC documents", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "tenant") return apiError("Only tenants can upload KYC documents", 403);

    // Refused before reading it, so nobody can fill the server's memory. The extra allows for the form around the file.
    const length = Number(req.headers.get("content-length"));
    if (!length || length > MAX_SIZE + 100_000) return apiError("File too large. Maximum size is 5MB", 413);
    if (!allow([{ key: `kyc:${authUser.userId}`, max: 20, minutes: 60 }])) return apiError("Too many uploads. Please try again in an hour.", 429);

    const formData = await req.formData();
    const file = formData.get("file");
    const docType = formData.get("docType");

    if (!(file instanceof File) || typeof docType !== "string") {
      return apiError("File and document type are required", 400);
    }

    if (!DOC_TYPES.includes(docType)) return apiError("Invalid document type", 400);

    if (file.size > MAX_SIZE) {
      return apiError("File too large. Maximum size is 5MB", 400);
    }
    const bytes = Buffer.from(await file.arrayBuffer());
    const mimeType = fileType(bytes);
    if (!mimeType) return apiError("Invalid file type. Allowed: PDF, JPG, JPEG, PNG", 400);

    const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
    if (!myTenant) return apiError("Tenant profile not found", 404);

    // Outside "public", so documents can only be opened through /api/kyc/[id]/file
    const uploadsDir = path.join(process.cwd(), "storage", "uploads", "kyc", myTenant.id);
    await mkdir(uploadsDir, { recursive: true });

    const storedName = `${docType}_${Date.now()}.${EXTENSIONS[mimeType]}`;
    const storagePath = path.join(uploadsDir, storedName);
    await writeFile(storagePath, bytes);

    const relativePath = `/uploads/kyc/${myTenant.id}/${storedName}`;

    // Check if doc type already exists - update if so
    const [existing] = await db.select().from(kycDocuments)
      .where(and(eq(kycDocuments.tenantId, myTenant.id), eq(kycDocuments.docType, docType as "government_id" | "pan" | "address_proof" | "photograph")));

    let doc;
    if (existing) {
      [doc] = await db.update(kycDocuments)
        .set({
          fileName: file.name,
          fileSize: file.size,
          mimeType,
          storagePath: relativePath,
          status: "uploaded",
          rejectionReason: null,
          verifiedById: null,
          verifiedAt: null,
          updatedAt: new Date(),
        })
        .where(eq(kycDocuments.id, existing.id))
        .returning();
      // Identity documents are not kept once replaced. Only from this tenant's own folder: demo documents are shared.
      const replaced = path.join(process.cwd(), "storage", existing.storagePath);
      if (path.dirname(replaced) === uploadsDir && replaced !== storagePath) {
        await unlink(replaced).catch(err => console.error("Could not delete the replaced KYC file:", err));
      }
    } else {
      [doc] = await db.insert(kycDocuments).values({
        tenantId: myTenant.id,
        docType: docType as "government_id" | "pan" | "address_proof" | "photograph",
        fileName: file.name,
        fileSize: file.size,
        mimeType,
        storagePath: relativePath,
        status: "uploaded",
      }).returning();
    }

    if (myTenant.propertyId) {
      await notifyOwner(myTenant.propertyId, "kyc", { title: "KYC document uploaded", body: `${myTenant.name} uploaded ${file.name}`, link: "/owner/kyc" });
    }

    return apiResponse(doc, 201);
  } catch (err) {
    console.error("KYC POST error:", err);
    return apiError("Failed to upload document", 500);
  }
}
