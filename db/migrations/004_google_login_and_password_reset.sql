-- ============================================================
-- Migration 004: Google sign-in and password reset
--
-- Adds users.google_sub (empty to begin with) and a table for password reset links.
-- No existing values are changed. Safe to run again.
-- Select the NestOps database, then run it (SSMS, or sqlcmd -b -d <database> -i <file>).
-- ============================================================
SET QUOTED_IDENTIFIER ON; -- required for the filtered index
GO
IF OBJECT_ID('dbo.users') IS NULL
    THROW 50001, 'NestOps tables not found. Select the correct database first.', 1;

IF COL_LENGTH('dbo.users', 'google_sub') IS NULL
    ALTER TABLE dbo.users ADD google_sub NVARCHAR(255) NULL;

IF OBJECT_ID('dbo.password_reset_tokens') IS NULL
    CREATE TABLE dbo.password_reset_tokens (
        token_hash  CHAR(64)      NOT NULL PRIMARY KEY, -- SHA-256; the token itself is only in the email
        user_id     NVARCHAR(36)  NOT NULL REFERENCES dbo.users(id) ON DELETE CASCADE,
        expires_at  DATETIME2     NOT NULL,
        created_at  DATETIME2     NOT NULL DEFAULT GETDATE()
    );
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_users_google_sub')
    CREATE UNIQUE INDEX uq_users_google_sub ON dbo.users(google_sub) WHERE google_sub IS NOT NULL;
GO
