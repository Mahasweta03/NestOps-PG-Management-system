import { execute, mssql } from "@/db";

/**
 * Creates this month's missing rent records and marks late ones as overdue.
 * Runs whenever rent is looked at, so it needs no scheduler. Safe to run at any time, any number of times.
 */
export async function updateRent() {
  const now = new Date();
  const month = now.getMonth() + 1;
  const today = `${now.getFullYear()}-${String(month).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
  const monthName = now.toLocaleDateString("en-IN", { month: "long", year: "numeric" });
  try {
    await execute(
      `SET XACT_ABORT ON;
       SET NOCOUNT ON;
       DECLARE @day DATE = CONVERT(DATE, @today);
       DECLARE @monthStart DATE = DATEFROMPARTS(YEAR(@day), MONTH(@day), 1);
       DECLARE @changed TABLE (tenant_id NVARCHAR(36), title NVARCHAR(255), body NVARCHAR(500));
       BEGIN TRANSACTION;

       INSERT INTO rent_payments (id, tenant_id, property_id, room_id, amount, due_date, status, month, year)
       OUTPUT INSERTED.tenant_id, N'Rent due', CONCAT(N'Your rent of ₹', CONVERT(DECIMAL(10, 0), INSERTED.amount), N' for ', @monthName, N' is ready to pay.')
         INTO @changed
       SELECT LOWER(CONVERT(NVARCHAR(36), NEWID())), t.id, t.property_id, t.room_id, t.rent_amount,
         -- Someone who joins after the due day gets five days to pay. Dates are stored in UTC.
         DATEADD(MINUTE, @utcOffset, CONVERT(DATETIME2, CASE WHEN d.due >= @day THEN d.due ELSE DATEADD(DAY, 5, @day) END)),
         'pending', MONTH(@day), YEAR(@day)
       FROM tenants t
       JOIN properties p ON p.id = t.property_id AND p.status = 'active'
       JOIN owners o ON o.user_id = p.owner_id AND o.auto_rent = 1
       CROSS APPLY (SELECT DATEFROMPARTS(YEAR(@day), MONTH(@day), o.rent_due_day) AS due) d
       WHERE t.status IN ('active', 'notice_period') AND t.room_id IS NOT NULL AND t.rent_amount > 0
         AND (t.move_in_date IS NULL OR t.move_in_date < DATEADD(MONTH, 1, @monthStart))
         AND (t.move_out_date IS NULL OR t.move_out_date >= @monthStart)
         AND NOT EXISTS (SELECT 1 FROM rent_payments r WITH (UPDLOCK, HOLDLOCK)
                         WHERE r.tenant_id = t.id AND r.year = YEAR(@day) AND r.month = MONTH(@day));

       -- Late once the whole due date has passed.
       UPDATE rent_payments SET status = 'overdue', updated_at = GETDATE()
       OUTPUT INSERTED.tenant_id, N'Rent overdue', CONCAT(N'Your rent of ₹', CONVERT(DECIMAL(10, 0), INSERTED.amount), N' for ',
         DATENAME(MONTH, DATEFROMPARTS(INSERTED.year, INSERTED.month, 1)), N' ', INSERTED.year, N' is overdue.')
         INTO @changed
       WHERE status = 'pending' AND due_date <= DATEADD(DAY, -1, SYSUTCDATETIME());

       INSERT INTO notifications (id, user_id, title, body, link)
       SELECT LOWER(CONVERT(NVARCHAR(36), NEWID())), t.user_id, c.title, c.body, '/tenant/rent'
       FROM @changed c JOIN tenants t ON t.id = c.tenant_id;
       COMMIT;`,
      {
        today:     { value: today,                   type: mssql.NVarChar },
        monthName: { value: monthName,               type: mssql.NVarChar },
        utcOffset: { value: now.getTimezoneOffset(), type: mssql.Int },
      }
    );
  } catch (err) {
    console.error("Monthly rent error:", err); // the page still loads with the records there are
  }
}
