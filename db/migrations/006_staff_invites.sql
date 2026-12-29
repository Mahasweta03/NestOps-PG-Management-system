-- ============================================================
-- Migration 006: staff invites
--
-- Adds the staff_invites table. No existing data is changed. Safe to run again.
-- Select the NestOps database, then run it (SSMS, or sqlcmd -b -d <database> -i <file>).
-- ============================================================
IF OBJECT_ID('dbo.properties') IS NULL
    THROW 50001, 'NestOps tables not found. Select the correct database first.', 1;

IF OBJECT_ID('dbo.staff_invites') IS NULL
    CREATE TABLE dbo.staff_invites (
        id          NVARCHAR(36)   NOT NULL PRIMARY KEY,
        token_hash  CHAR(64)       NOT NULL UNIQUE, -- SHA-256; the token itself is only in the email
        email       NVARCHAR(255)  NOT NULL,
        name        NVARCHAR(255)  NOT NULL,
        property_id NVARCHAR(36)   NOT NULL REFERENCES dbo.properties(id) ON DELETE CASCADE,
        expires_at  DATETIME2      NOT NULL,
        created_at  DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        INDEX idx_staff_invites_email (email)
    );
GO
