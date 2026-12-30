import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { rentPayments, tenants, users, properties, rooms } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { isUniqueViolation } from "@/db";
import { notifyTenant } from "@/lib/notify";
import { updateRent } from "@/lib/rent";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, and, inArray, desc } from "@/db/query-builder";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);

    await updateRent();
    const url = new URL(req.url);
    const propertyId = url.searchParams.get("propertyId");
    const status = url.searchParams.get("status");

    if (authUser.role === "tenant") {
      const [myTenant] = await db.select().from(tenants).where(eq(tenants.userId, authUser.userId));
      if (!myTenant) return apiError("Tenant not found", 404);

      const payments = await db.select().from(rentPayments)
        .where(eq(rentPayments.tenantId, myTenant.id))
        .orderBy(desc(rentPayments.dueDate));
      return apiResponse(payments);
    }

    if (authUser.role === "owner") {
      const ownerProps = await db.select({ id: properties.id }).from(properties)
        .where(eq(properties.ownerId, authUser.userId));
      const propIds = ownerProps.map(p => p.id);
      if (propIds.length === 0) return apiResponse([]);

      const conditions = [inArray(rentPayments.propertyId, propIds)];
      if (propertyId) conditions.push(eq(rentPayments.propertyId, propertyId));
      if (status) conditions.push(eq(rentPayments.status, status as "pending" | "paid" | "overdue"));

      const payments = await db.select({
        payment: rentPayments,
        tenantUser: { name: tenants.name, email: users.email },
        room: { roomNumber: rooms.roomNumber },
        property: { name: properties.name },
      }).from(rentPayments)
        .leftJoin(tenants, eq(rentPayments.tenantId, tenants.id))
        .leftJoin(users, eq(tenants.userId, users.id))
        .leftJoin(rooms, eq(rentPayments.roomId, rooms.id))
        .leftJoin(properties, eq(rentPayments.propertyId, properties.id))
        .where(and(...conditions))
        .orderBy(desc(rentPayments.dueDate));

      return apiResponse(payments.map(p => ({
        ...p.payment,
        tenantName: p.tenantUser?.name || "",
        roomNumber: p.room?.roomNumber || "",
        propertyName: p.property?.name || "",
      })));
    }

    return apiError("Forbidden", 403);
  } catch (err) {
    console.error("Rent GET error:", err);
    return apiError("Failed to fetch rent", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const body = await req.json();
    const { tenantId, amount, dueDate, month, year, notes } = body;

    if (!tenantId || !amount || !dueDate || !month || !year) {
      return apiError("Required fields missing", 400);
    }

    const [tenant] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
    if (!tenant || !tenant.propertyId || !tenant.roomId) {
      return apiError("Tenant not fully allocated", 400);
    }

    const [property] = await db.select().from(properties)
      .where(and(eq(properties.id, tenant.propertyId), eq(properties.ownerId, authUser.userId)));
    if (!property) return apiError("Tenant not found", 404);

    const [payment] = await db.insert(rentPayments).values({
      tenantId,
      propertyId: tenant.propertyId,
      roomId: tenant.roomId,
      amount: amount.toString(),
      dueDate: new Date(dueDate),
      status: "pending",
      month,
      year,
      notes: notes || null,
    }).returning();

    await notifyTenant(tenantId, { title: "Rent due", body: `Your rent of ₹${Number(amount).toLocaleString("en-IN")} is ready to pay.`, link: "/tenant/rent" });

    return apiResponse(payment, 201);
  } catch (err) {
    if (isUniqueViolation(err)) return apiError("This tenant already has a rent record for that month", 409);
    console.error("Rent POST error:", err);
    return apiError("Failed to create rent record", 500);
  }
}
