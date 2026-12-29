-- ============================================================
-- Migration 008: visitor gate passes
--
-- Adds visitors.pass_token (in the QR code and link) and visitors.pass_code (6 digits),
-- and the visitor status 'cancelled'. No existing values are changed. Safe to run again.
-- Select the NestOps database, then run it (SSMS, or sqlcmd -b -d <database> -i <file>).
-- ============================================================
SET QUOTED_IDENTIFIER ON;
GO
IF OBJECT_ID('dbo.visitors') IS NULL
    THROW 50001, 'NestOps tables not found. Select the correct database first.', 1;

IF COL_LENGTH('dbo.visitors', 'pass_token') IS NULL
    ALTER TABLE dbo.visitors ADD pass_token CHAR(32) NULL, pass_code CHAR(6) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_visitor_pass_token')
    CREATE UNIQUE INDEX uq_visitor_pass_token ON dbo.visitors(pass_token) WHERE pass_token IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_visitor_pass_code')
    CREATE UNIQUE INDEX uq_visitor_pass_code ON dbo.visitors(property_id, pass_code) WHERE pass_code IS NOT NULL;

IF NOT EXISTS (SELECT 1 FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('dbo.visitors') AND definition LIKE '%cancelled%')
BEGIN
    SET XACT_ABORT ON;
    BEGIN TRANSACTION;
    DECLARE @drop NVARCHAR(MAX) = N'';
    SELECT @drop += N'ALTER TABLE dbo.visitors DROP CONSTRAINT ' + QUOTENAME(name) + N';'
    FROM sys.check_constraints WHERE parent_object_id = OBJECT_ID('dbo.visitors') AND definition LIKE '%checked_in%';
    EXEC(@drop);
    ALTER TABLE dbo.visitors ADD CONSTRAINT ck_visitor_status
        CHECK (status IN ('pending', 'approved', 'rejected', 'checked_in', 'checked_out', 'cancelled'));
    COMMIT;
END
GO
