import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { expenses, properties } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, and, inArray, desc } from "@/db/query-builder";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const url = new URL(req.url);
    const propertyId = url.searchParams.get("propertyId");

    const ownerProps = await db.select({ id: properties.id, name: properties.name }).from(properties)
      .where(eq(properties.ownerId, authUser.userId));
    const propIds = ownerProps.map(p => p.id);
    if (propIds.length === 0) return apiResponse([]);

    const conditions = [inArray(expenses.propertyId, propIds)];
    if (propertyId) conditions.push(eq(expenses.propertyId, propertyId));

    const expList = await db.select().from(expenses)
      .where(and(...conditions))
      .orderBy(desc(expenses.date));

    const enriched = expList.map(e => ({
      ...e,
      propertyName: ownerProps.find(p => p.id === e.propertyId)?.name || "",
    }));

    return apiResponse(enriched);
  } catch (err) {
    console.error("Expenses GET error:", err);
    return apiError("Failed to fetch expenses", 500);
  }
}

export async function POST(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const body = await req.json();
    const { propertyId, category, amount, description, date } = body;

    if (!propertyId || !category || !amount || !description || !date) {
      return apiError("All fields are required", 400);
    }

    const [prop] = await db.select().from(properties)
      .where(and(eq(properties.id, propertyId), eq(properties.ownerId, authUser.userId)));
    if (!prop) return apiError("Property not found", 404);

    const [expense] = await db.insert(expenses).values({
      propertyId,
      ownerId: authUser.userId,
      category,
      amount: amount.toString(),
      description,
      date: new Date(date),
    }).returning();

    return apiResponse(expense, 201);
  } catch (err) {
    console.error("Expenses POST error:", err);
    return apiError("Failed to create expense", 500);
  }
}
