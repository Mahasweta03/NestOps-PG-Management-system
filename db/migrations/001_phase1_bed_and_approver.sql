-- ============================================================
-- Migration 001: optional bed assignments and visitor approvers
--
-- NOT APPLIED AUTOMATICALLY. Back up the database first, select the NestOps
-- database, then run the whole script (SSMS, or sqlcmd -b -d <database> -i <file>).
--
--  1. Replaces the UNIQUE constraint on tenants.bed_id, which allows only one
--     tenant without a bed, with a unique index that ignores NULL.
--  2. Makes visitors.approved_by_id reference users(id), so owners and staff can
--     both be recorded. Databases that already do this are left unchanged.
--
-- No rows are changed or deleted. Safe to run again. Any error rolls it all back.
-- ============================================================
SET NOCOUNT ON;
SET XACT_ABORT ON;
SET QUOTED_IDENTIFIER ON;
SET ANSI_NULLS ON;
GO

BEGIN TRY
    BEGIN TRANSACTION;

    IF OBJECT_ID('dbo.tenants') IS NULL OR OBJECT_ID('dbo.visitors') IS NULL
        THROW 50001, 'NestOps tables not found. Select the correct database first.', 1;

    IF EXISTS (SELECT 1 FROM dbo.tenants WHERE bed_id IS NOT NULL GROUP BY bed_id HAVING COUNT(*) > 1)
        THROW 50002, 'Some beds are assigned to more than one tenant. Resolve them first.', 1;

    -- 1. tenants.bed_id
    DECLARE @sql NVARCHAR(MAX) = N'';
    SELECT @sql += N'ALTER TABLE dbo.tenants DROP CONSTRAINT ' + QUOTENAME(kc.name) + N';'
    FROM sys.key_constraints kc
    WHERE kc.parent_object_id = OBJECT_ID('dbo.tenants') AND kc.type = 'UQ'
      AND 1 = (SELECT COUNT(*) FROM sys.index_columns ic
               WHERE ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id)
      AND EXISTS (SELECT 1 FROM sys.index_columns ic
                  WHERE ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id
                    AND COL_NAME(ic.object_id, ic.column_id) = 'bed_id');
    EXEC sp_executesql @sql;

    IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('dbo.tenants') AND name = 'uq_tenant_bed')
        CREATE UNIQUE INDEX uq_tenant_bed ON dbo.tenants(bed_id) WHERE bed_id IS NOT NULL;

    -- 2. visitors.approved_by_id
    SET @sql = N'';
    SELECT @sql += N'ALTER TABLE dbo.visitors DROP CONSTRAINT ' + QUOTENAME(fk.name) + N';'
    FROM sys.foreign_keys fk
    JOIN sys.foreign_key_columns fkc ON fkc.constraint_object_id = fk.object_id
    WHERE fk.parent_object_id = OBJECT_ID('dbo.visitors')
      AND COL_NAME(fkc.parent_object_id, fkc.parent_column_id) = 'approved_by_id'
      AND fk.referenced_object_id <> OBJECT_ID('dbo.users');
    EXEC sp_executesql @sql;

    IF NOT EXISTS (
        SELECT 1 FROM sys.foreign_key_columns
        WHERE parent_object_id = OBJECT_ID('dbo.visitors')
          AND COL_NAME(parent_object_id, parent_column_id) = 'approved_by_id'
          AND referenced_object_id = OBJECT_ID('dbo.users'))
        ALTER TABLE dbo.visitors WITH CHECK
            ADD CONSTRAINT fk_visitors_approved_by_user FOREIGN KEY (approved_by_id) REFERENCES dbo.users(id);

    COMMIT TRANSACTION;
    PRINT 'Migration 001 complete.';
END TRY
BEGIN CATCH
    IF @@TRANCOUNT > 0 ROLLBACK TRANSACTION;
    THROW;
END CATCH;
GO

-- Read-only report: beds whose status disagrees with their tenant, left behind by
-- the old allocation code. Review these; the migration does not change them.
SELECT b.id AS bed_id, r.room_number, b.bed_number, b.status AS bed_status, t.id AS tenant_id, t.status AS tenant_status
FROM dbo.beds b
JOIN dbo.rooms r ON r.id = b.room_id
LEFT JOIN dbo.tenants t ON t.bed_id = b.id
WHERE (b.status = 'occupied' AND (t.id IS NULL OR t.status = 'moved_out'))
   OR (b.status = 'available' AND t.id IS NOT NULL);
GO
