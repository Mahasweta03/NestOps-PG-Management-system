import { execute, isUniqueViolation, mssql } from "@/db";
import { db, eq } from "@/db/query-builder";
import { tenants } from "@/db/schema";

const TENANT_STATUSES = ["pending", "active", "notice_period", "moved_out"];

/** A rejected allocation, with the HTTP status the API should answer with. */
export class AllocationError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

/** Forms send "" for "nothing selected". undefined still means "not provided". */
export function optionalId(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  if (typeof value !== "string") throw new AllocationError("Invalid allocation ID", 400);
  return value;
}

/** Only an explicit null clears a date; a missing or blank one leaves it unchanged. */
export function optionalDate(value: unknown, label: string): Date | null | undefined {
  if (value === undefined || value === "") return undefined;
  if (value === null) return null;
  const date = new Date(value as string);
  if (Number.isNaN(date.getTime())) throw new AllocationError(`Invalid ${label} date`, 400);
  return date;
}

export function optionalAmount(value: unknown): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null || value === "") return null;
  const amount = Number(value);
  if (!Number.isFinite(amount) || amount < 0) throw new AllocationError("Invalid rent amount", 400);
  return amount.toString();
}

/** Errors raised by ALLOCATION_SQL. */
const SQL_ERRORS: Record<number, [message: string, status: number]> = {
  51001: ["Tenant not found", 404],
  51002: ["Select a property for this tenant", 400],
  51003: ["Forbidden", 403],
  51004: ["Room does not belong to the selected property", 400],
  51005: ["Bed does not belong to the selected room", 400],
  51006: ["Bed is under maintenance", 409],
  51007: ["Bed is already occupied by another tenant", 409],
};

// One batch, so the transaction never waits on Node between statements while holding
// locks. (Queries share a few worker threads; requests blocked on those locks could
// otherwise use them all and stall the request that needs to commit.)
const ALLOCATION_SQL = `
SET NOCOUNT ON;
SET XACT_ABORT ON;
BEGIN TRY
  BEGIN TRANSACTION;

  DECLARE @found BIT = 0, @oldProperty NVARCHAR(36), @oldRoom NVARCHAR(36), @oldBed NVARCHAR(36), @oldStatus NVARCHAR(50);
  SELECT @found = 1, @oldProperty = property_id, @oldRoom = room_id, @oldBed = bed_id, @oldStatus = status
  FROM tenants WITH (UPDLOCK, ROWLOCK) WHERE id = @tenantId;
  IF @found = 0 THROW 51001, 'Tenant not found', 1;

  DECLARE @newProperty NVARCHAR(36) = CASE WHEN @setProperty = 1 THEN @propertyId ELSE @oldProperty END;
  IF @oldProperty IS NULL AND @newProperty IS NULL THROW 51002, 'No property', 1;

  -- The owner must own both sides of a move: it frees a bed in one and fills one in the other.
  IF EXISTS (SELECT 1 FROM (VALUES (@oldProperty), (@newProperty)) AS v(id)
             WHERE v.id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM properties p WHERE p.id = v.id AND p.owner_id = @ownerId))
    THROW 51003, 'Forbidden', 1;

  -- Anything not provided is kept, unless the move makes it invalid.
  DECLARE @newRoom NVARCHAR(36) = CASE WHEN @setRoom = 1 THEN @roomId WHEN @newProperty = @oldProperty THEN @oldRoom END;
  DECLARE @newBed NVARCHAR(36) = CASE WHEN @setBed = 1 THEN @bedId ELSE @oldBed END;
  IF COALESCE(@status, @oldStatus) = 'moved_out' SET @newBed = NULL;

  -- Lock both beds in a fixed order so two tenants swapping beds cannot deadlock.
  DECLARE @firstBed NVARCHAR(36), @lastBed NVARCHAR(36), @locked NVARCHAR(36);
  SELECT @firstBed = MIN(id), @lastBed = MAX(id) FROM (VALUES (@oldBed), (@newBed)) AS v(id) WHERE id IS NOT NULL;
  SELECT @locked = id FROM beds WITH (UPDLOCK, ROWLOCK) WHERE id = @firstBed;
  SELECT @locked = id FROM beds WITH (UPDLOCK, ROWLOCK) WHERE id = @lastBed;

  IF @newBed IS NOT NULL
  BEGIN
    DECLARE @bedRoom NVARCHAR(36), @bedStatus NVARCHAR(50);
    SELECT @bedRoom = room_id, @bedStatus = status FROM beds WHERE id = @newBed;
    IF @setBed = 1 AND @setRoom = 0 SET @newRoom = @bedRoom;
    IF @bedRoom IS NULL OR @newRoom IS NULL OR @bedRoom <> @newRoom
    BEGIN
      IF @setBed = 1 THROW 51005, 'Wrong room', 1;
      SET @newBed = NULL; -- The room changed without a new bed being chosen.
    END;
  END;

  IF @newRoom IS NOT NULL AND NOT EXISTS (SELECT 1 FROM rooms WHERE id = @newRoom AND property_id = @newProperty)
    THROW 51004, 'Wrong property', 1;

  IF @newBed IS NOT NULL AND (@oldBed IS NULL OR @newBed <> @oldBed)
  BEGIN
    IF @bedStatus = 'maintenance' THROW 51006, 'Maintenance', 1;
    IF EXISTS (SELECT 1 FROM tenants WHERE bed_id = @newBed AND status <> 'moved_out') THROW 51007, 'Occupied', 1;
    -- Tenants who moved out before beds were released automatically may still hold one.
    UPDATE tenants SET bed_id = NULL, updated_at = GETDATE() WHERE bed_id = @newBed;
  END;

  UPDATE tenants SET
    property_id   = @newProperty,
    room_id       = @newRoom,
    bed_id        = @newBed,
    status        = COALESCE(@status, status),
    rent_amount   = CASE WHEN @setRent = 1 THEN @rentAmount ELSE rent_amount END,
    move_in_date  = CASE WHEN @setMoveIn = 1 THEN @moveInDate ELSE move_in_date END,
    -- Always set for someone who moved out: their access ends 30 days later.
    move_out_date = CASE WHEN COALESCE(@status, status) = 'moved_out'
                           THEN COALESCE(@moveOutDate, CASE WHEN status = 'moved_out' THEN move_out_date END, GETDATE())
                         WHEN @setMoveOut = 1 THEN @moveOutDate
                         WHEN status = 'moved_out' THEN NULL -- they came back
                         ELSE move_out_date END,
    updated_at    = GETDATE()
  WHERE id = @tenantId;

  -- A bed under maintenance stays that way when its tenant leaves.
  IF @oldBed IS NOT NULL AND (@newBed IS NULL OR @newBed <> @oldBed)
    UPDATE beds SET status = 'available', updated_at = GETDATE() WHERE id = @oldBed AND status = 'occupied';
  IF @newBed IS NOT NULL AND (@oldBed IS NULL OR @newBed <> @oldBed)
    UPDATE beds SET status = 'occupied', updated_at = GETDATE() WHERE id = @newBed;

  COMMIT TRANSACTION;
END TRY
BEGIN CATCH
  IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
  THROW;
END CATCH;`;

/**
 * Update a tenant's property, room, bed, status, rent and dates as one transaction.
 * The tenant and any affected beds are locked, so concurrent requests cannot
 * give the same bed to two tenants or leave a bed's status out of step.
 */
export async function updateAllocation(tenantId: string, ownerId: string, body: Record<string, unknown>) {
  const propertyId = optionalId(body.propertyId);
  const roomId = optionalId(body.roomId);
  const bedId = optionalId(body.bedId);
  const rentAmount = optionalAmount(body.rentAmount);
  const moveInDate = optionalDate(body.moveInDate, "move-in");
  const moveOutDate = optionalDate(body.moveOutDate, "move-out");
  const status = (body.status || null) as string | null;
  if (status && !TENANT_STATUSES.includes(status)) throw new AllocationError("Invalid tenant status", 400);

  const text = (value: string | null | undefined) => ({ value: value ?? null, type: mssql.NVarChar });
  const date = (value: Date | null | undefined) => ({ value: value ?? null, type: mssql.DateTime2 });
  const provided = (value: unknown) => ({ value: value !== undefined, type: mssql.Bit });

  try {
    await execute(ALLOCATION_SQL, {
      tenantId: text(tenantId),
      ownerId: text(ownerId),
      setProperty: provided(propertyId),
      propertyId: text(propertyId),
      setRoom: provided(roomId),
      roomId: text(roomId),
      setBed: provided(bedId),
      bedId: text(bedId),
      status: text(status),
      setRent: provided(rentAmount),
      rentAmount: text(rentAmount),
      setMoveIn: provided(moveInDate),
      moveInDate: date(moveInDate),
      setMoveOut: provided(moveOutDate),
      moveOutDate: date(moveOutDate),
    });
  } catch (err) {
    const known = SQL_ERRORS[Number((err as { number?: unknown }).number)];
    if (known) throw new AllocationError(...known);
    if (bedId && isUniqueViolation(err)) throw new AllocationError(...SQL_ERRORS[51007]);
    throw err;
  }

  const [updated] = await db.select().from(tenants).where(eq(tenants.id, tenantId));
  return updated;
}
