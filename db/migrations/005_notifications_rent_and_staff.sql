-- ============================================================
-- Migration 005: notifications, monthly rent and staff properties
--
--  1. Adds a notifications table.
--  2. Adds owners.auto_rent (on) and owners.rent_due_day (5), and allows only one
--     rent record per tenant and month.
--  3. Adds staff.property_id. Existing staff are not linked to a property, so they
--     see nothing until an owner adds them on the Staff page.
--
-- No existing values are changed. Safe to run again.
-- Select the NestOps database, then run it (SSMS, or sqlcmd -b -d <database> -i <file>).
-- ============================================================
SET QUOTED_IDENTIFIER ON;
GO
IF OBJECT_ID('dbo.rent_payments') IS NULL
    THROW 50001, 'NestOps tables not found. Select the correct database first.', 1;
IF EXISTS (SELECT 1 FROM dbo.rent_payments GROUP BY tenant_id, year, month HAVING COUNT(*) > 1)
    THROW 50002, 'Some tenants have two rent records for the same month. Resolve them first.', 1;

IF OBJECT_ID('dbo.notifications') IS NULL
BEGIN
    CREATE TABLE dbo.notifications (
        id          NVARCHAR(36)   NOT NULL PRIMARY KEY,
        user_id     NVARCHAR(36)   NOT NULL REFERENCES dbo.users(id) ON DELETE CASCADE,
        title       NVARCHAR(255)  NOT NULL,
        body        NVARCHAR(500)  NOT NULL,
        link        NVARCHAR(255)  NOT NULL,
        read_at     DATETIME2      NULL,
        created_at  DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME()
    );
    CREATE INDEX idx_notifications_user ON dbo.notifications(user_id, created_at DESC);
END

IF COL_LENGTH('dbo.owners', 'auto_rent') IS NULL
    ALTER TABLE dbo.owners ADD auto_rent BIT NOT NULL DEFAULT 1;
IF COL_LENGTH('dbo.owners', 'rent_due_day') IS NULL
    ALTER TABLE dbo.owners ADD rent_due_day INT NOT NULL DEFAULT 5 CHECK (rent_due_day BETWEEN 1 AND 28);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_rent_tenant_month')
    CREATE UNIQUE INDEX uq_rent_tenant_month ON dbo.rent_payments(tenant_id, year, month);

IF COL_LENGTH('dbo.staff', 'property_id') IS NULL
    ALTER TABLE dbo.staff ADD property_id NVARCHAR(36) NULL REFERENCES dbo.properties(id);
GO
