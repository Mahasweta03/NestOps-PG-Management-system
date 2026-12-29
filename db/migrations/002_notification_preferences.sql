-- ============================================================
-- Migration 002: owner notification preferences
--
-- Adds one table. No existing tables or rows are changed. Safe to run again.
-- Select the NestOps database, then run it (SSMS, or sqlcmd -b -d <database> -i <file>).
-- ============================================================
IF OBJECT_ID('dbo.users') IS NULL
    THROW 50001, 'NestOps tables not found. Select the correct database first.', 1;

IF OBJECT_ID('dbo.notification_preferences') IS NULL
    CREATE TABLE dbo.notification_preferences (
        user_id     NVARCHAR(36)  NOT NULL PRIMARY KEY REFERENCES dbo.users(id) ON DELETE CASCADE,
        complaints  BIT           NOT NULL DEFAULT 1,
        rent        BIT           NOT NULL DEFAULT 1,
        kyc         BIT           NOT NULL DEFAULT 1,
        visitors    BIT           NOT NULL DEFAULT 1,
        updated_at  DATETIME2     NOT NULL DEFAULT GETDATE()
    );
GO
