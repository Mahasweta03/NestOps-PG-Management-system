import { NextRequest } from "next/server";
import { db } from "@/db/query-builder";
import { properties, rooms, beds, tenants, rentPayments, complaints, expenses, kycDocuments, visitors } from "@/db/schema";
import { getAuthUser } from "@/lib/auth";
import { updateRent } from "@/lib/rent";
import { apiResponse, apiError } from "@/lib/utils";
import { eq, and, inArray, desc, gte } from "@/db/query-builder";

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    await updateRent();
    const ownerProps = await db.select().from(properties)
      .where(eq(properties.ownerId, authUser.userId));
    const propIds = ownerProps.map(p => p.id);

    if (propIds.length === 0) {
      return apiResponse({
        summary: { properties: 0, tenants: 0, occupancyRate: 0, pendingRent: 0, totalRevenue: 0, openComplaints: 0 },
        monthlyRevenue: [],
        occupancyOverview: { occupied: 0, available: 0, maintenance: 0 },
        expensesByCategory: [],
        rentSummary: { paid: 0, pending: 0, overdue: 0 },
        kycSummary: { verified: 0, pending: 0, rejected: 0 },
        recentComplaints: [],
        pendingRents: [],
      });
    }

    // Rooms and beds
    const allRooms = await db.select().from(rooms)
      .where(and(inArray(rooms.propertyId, propIds), eq(rooms.isActive, true)));
    const roomIds = allRooms.map(r => r.id);

    let totalBeds = 0;
    let occupiedBeds = 0;
    let availableBeds = 0;
    let maintenanceBeds = 0;

    for (const roomId of roomIds) {
      const bedList = await db.select().from(beds).where(eq(beds.roomId, roomId));
      totalBeds += bedList.length;
      occupiedBeds += bedList.filter(b => b.status === "occupied").length;
      availableBeds += bedList.filter(b => b.status === "available").length;
      maintenanceBeds += bedList.filter(b => b.status === "maintenance").length;
    }

    // Tenants
    const activeTenants = await db.select().from(tenants)
      .where(and(inArray(tenants.propertyId, propIds), eq(tenants.status, "active")));

    // Rent
    const allRent = await db.select().from(rentPayments)
      .where(inArray(rentPayments.propertyId, propIds))
      .orderBy(desc(rentPayments.dueDate));

    const pendingRent = allRent.filter(r => r.status === "pending" || r.status === "overdue");
    const paidRent = allRent.filter(r => r.status === "paid");
    const overdueRent = allRent.filter(r => r.status === "overdue");

    const totalPendingAmount = pendingRent.reduce((sum, r) => sum + parseFloat(r.amount), 0);
    const totalRevenue = paidRent.reduce((sum, r) => sum + parseFloat(r.amount), 0);

    // Monthly revenue (last 6 months)
    const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
    const currentMonth = new Date().getMonth();
    const currentYear = new Date().getFullYear();

    const monthlyRevenue = [];
    for (let i = 5; i >= 0; i--) {
      const monthIdx = (currentMonth - i + 12) % 12;
      const year = currentMonth - i < 0 ? currentYear - 1 : currentYear;
      const monthPayments = paidRent.filter(r => r.month === monthIdx + 1 && r.year === year);
      const revenue = monthPayments.reduce((sum, r) => sum + parseFloat(r.amount), 0);
      monthlyRevenue.push({ month: months[monthIdx], revenue });
    }

    // Expenses
    const allExpenses = await db.select().from(expenses)
      .where(inArray(expenses.propertyId, propIds));
    const thisMonthExpenses = allExpenses.filter(e => {
      const d = new Date(e.date);
      return d.getMonth() === currentMonth && d.getFullYear() === currentYear;
    });
    const sumExpenses = (list: typeof allExpenses) => list.reduce((sum, e) => sum + parseFloat(e.amount), 0);
    const totalExpenses = sumExpenses(allExpenses);

    const expensesByCategory: Record<string, number> = {};
    allExpenses.forEach(e => {
      expensesByCategory[e.category] = (expensesByCategory[e.category] || 0) + parseFloat(e.amount);
    });

    // Complaints
    const allComplaints = await db.select().from(complaints)
      .where(inArray(complaints.propertyId, propIds))
      .orderBy(desc(complaints.createdAt));
    const openComplaints = allComplaints.filter(c => c.status !== "closed" && c.status !== "resolved");

    // KYC
    const tenantIds = activeTenants.map(t => t.id);
    const allKyc = tenantIds.length > 0
      ? await db.select().from(kycDocuments).where(inArray(kycDocuments.tenantId, tenantIds))
      : [];

    const kycSummary = {
      verified: allKyc.filter(k => k.status === "verified").length,
      pending: allKyc.filter(k => k.status === "uploaded" || k.status === "under_review").length,
      rejected: allKyc.filter(k => k.status === "rejected").length,
    };

    // Recent complaints for dashboard
    const recentComplaints = allComplaints.slice(0, 5).map(c => ({
      id: c.id,
      title: c.title,
      roomId: c.roomId,
      priority: c.priority,
      status: c.status,
      createdAt: c.createdAt,
    }));

    // Pending rents for dashboard
    const pendingRents = pendingRent.slice(0, 5);

    return apiResponse({
      summary: {
        properties: ownerProps.length,
        tenants: activeTenants.length,
        occupancyRate: totalBeds > 0 ? Math.round((occupiedBeds / totalBeds) * 100) : 0,
        pendingRent: totalPendingAmount,
        totalRevenue,
        openComplaints: openComplaints.length,
        totalExpenses,
        netRevenue: totalRevenue - totalExpenses,
        thisMonthExpenses: sumExpenses(thisMonthExpenses),
      },
      monthlyRevenue,
      occupancyOverview: { occupied: occupiedBeds, available: availableBeds, maintenance: maintenanceBeds },
      expensesByCategory: Object.entries(expensesByCategory).map(([category, amount]) => ({ category, amount })),
      rentSummary: {
        paid: paidRent.length,
        pending: pendingRent.filter(r => r.status === "pending").length,
        overdue: overdueRent.length,
      },
      kycSummary,
      recentComplaints,
      pendingRents,
    });
  } catch (err) {
    console.error("Analytics GET error:", err);
    return apiError("Failed to fetch analytics", 500);
  }
}
