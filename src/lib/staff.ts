import { query, mssql } from "@/db";

/** The property a staff member works at. Null if no owner has added them, or their account is inactive. */
export async function staffProperty(userId: string): Promise<string | null> {
  const [row] = await query<{ property_id: string | null }>(
    "SELECT s.property_id FROM staff s JOIN users u ON u.id = s.user_id WHERE s.user_id = @id AND u.is_active = 1 AND u.role = 'staff'",
    { id: { value: userId, type: mssql.NVarChar } }
  );
  return row?.property_id ?? null;
}
