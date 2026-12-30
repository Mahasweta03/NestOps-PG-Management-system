import { NextRequest } from "next/server";
import { query, execute, mssql } from "@/db";
import { getAuthUser } from "@/lib/auth";
import { apiResponse, apiError } from "@/lib/utils";

interface Preferences { complaints: boolean; rent: boolean; kyc: boolean; visitors: boolean }

export async function GET(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const [saved] = await query<Preferences>(
      "SELECT complaints, rent, kyc, visitors FROM notification_preferences WHERE user_id = @id",
      { id: { value: authUser.userId, type: mssql.NVarChar } }
    );
    return apiResponse(saved ?? { complaints: true, rent: true, kyc: true, visitors: true });
  } catch (err) {
    console.error("Notifications GET error:", err);
    return apiError("Failed to load notification preferences", 500);
  }
}

export async function PUT(req: NextRequest) {
  try {
    const authUser = await getAuthUser(req);
    if (!authUser) return apiError("Unauthorized", 401);
    if (authUser.role !== "owner") return apiError("Forbidden", 403);

    const { complaints, rent, kyc, visitors } = await req.json();
    if ([complaints, rent, kyc, visitors].some(value => typeof value !== "boolean")) {
      return apiError("Every preference must be true or false", 400);
    }

    await execute(
      `SET XACT_ABORT ON;
       BEGIN TRANSACTION;
       UPDATE notification_preferences WITH (UPDLOCK, SERIALIZABLE)
         SET complaints = @complaints, rent = @rent, kyc = @kyc, visitors = @visitors, updated_at = GETDATE()
         WHERE user_id = @id;
       IF @@ROWCOUNT = 0
         INSERT INTO notification_preferences (user_id, complaints, rent, kyc, visitors)
         VALUES (@id, @complaints, @rent, @kyc, @visitors);
       COMMIT;`,
      {
        id:         { value: authUser.userId, type: mssql.NVarChar },
        complaints: { value: complaints,      type: mssql.Bit },
        rent:       { value: rent,            type: mssql.Bit },
        kyc:        { value: kyc,             type: mssql.Bit },
        visitors:   { value: visitors,        type: mssql.Bit },
      }
    );
    return apiResponse({ complaints, rent, kyc, visitors });
  } catch (err) {
    console.error("Notifications PUT error:", err);
    return apiError("Failed to save notification preferences", 500);
  }
}
