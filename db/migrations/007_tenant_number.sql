-- ============================================================
-- Migration 007: tenant numbers
--
-- Adds tenants.tenant_number, the Tenant ID people see: the year of joining the system
-- and a serial number, such as 20260001. Existing tenants are numbered in the order they
-- joined. tenants.id stays the internal key, so no links between records change.
-- Safe to run again.
-- Select the NestOps database, then run it (SSMS, or sqlcmd -b -d <database> -i <file>).
-- ============================================================
SET QUOTED_IDENTIFIER ON;
GO
IF OBJECT_ID('dbo.tenants') IS NULL
    THROW 50001, 'NestOps tables not found. Select the correct database first.', 1;
GO
IF COL_LENGTH('dbo.tenants', 'tenant_number') IS NULL
BEGIN
    SET XACT_ABORT ON;
    BEGIN TRANSACTION;
    ALTER TABLE dbo.tenants ADD tenant_number INT NULL;
    EXEC('WITH numbered AS (
            SELECT tenant_number, YEAR(created_at) * 10000 + ROW_NUMBER() OVER (ORDER BY created_at, id) AS number FROM dbo.tenants
          )
          UPDATE numbered SET tenant_number = number;');
    DECLARE @next INT = (SELECT COUNT(*) + 1 FROM dbo.tenants);
    IF OBJECT_ID('dbo.tenant_number_seq') IS NULL
        EXEC('CREATE SEQUENCE dbo.tenant_number_seq AS INT START WITH ' + @next);
    ELSE
        EXEC('ALTER SEQUENCE dbo.tenant_number_seq RESTART WITH ' + @next);
    EXEC('ALTER TABLE dbo.tenants ALTER COLUMN tenant_number INT NOT NULL;
          ALTER TABLE dbo.tenants ADD CONSTRAINT uq_tenant_number UNIQUE (tenant_number);
          ALTER TABLE dbo.tenants ADD CONSTRAINT df_tenant_number
            DEFAULT (YEAR(GETDATE()) * 10000 + NEXT VALUE FOR dbo.tenant_number_seq) FOR tenant_number;');
    COMMIT;
END
GO
