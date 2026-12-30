import { NextRequest } from "next/server";
import { query, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { createPass, findPass, publicPass } from "@/lib/gate-pass";
import { apiResponse, apiError } from "@/lib/utils";

/** The tenant's copy of the pass, to share with their visitor. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "tenant") return apiError("Forbidden", 403);

    const { id } = await params;
    const [own] = await query(
      "SELECT v.id FROM visitors v JOIN tenants t ON t.id = v.tenant_id WHERE v.id = @id AND t.user_id = @userId",
      { id: { value: id, type: mssql.NVarChar }, userId: { value: authUser.userId, type: mssql.NVarChar } }
    );
    if (!own) return apiError("Visitor not found", 404);

    await createPass(id); // for visitors approved before gate passes existed
    const pass = await findPass("id", id);
    if (!pass) return apiError("The gate pass is ready once the visit is approved", 409);
    return apiResponse({ ...publicPass(pass), visitorPhone: pass.visitorPhone });
  } catch (err) {
    console.error("Visitor pass error:", err);
    return apiError("Could not open the gate pass", 500);
  }
}
