-- ============================================================
-- Migration 009: tenant invites and sign-in security
--
-- Renames staff_invites to invites and lets an invite be for a tenant, with an optional
-- room, bed, rent and move-in date. Adds users.session_version: raising it signs that
-- person out everywhere. Gives tenants who already moved out a move-out date if they have
-- none, because their access ends 30 days after it. Safe to run again.
-- Select the NestOps database, then run it (SSMS, or sqlcmd -b -d <database> -i <file>).
-- ============================================================
IF OBJECT_ID('dbo.staff_invites') IS NULL AND OBJECT_ID('dbo.invites') IS NULL
    THROW 50001, 'staff_invites not found. Select the correct database and run migration 006 first.', 1;

IF OBJECT_ID('dbo.invites') IS NULL
    EXEC sp_rename 'dbo.staff_invites', 'invites';
GO
IF COL_LENGTH('dbo.invites', 'role') IS NULL
    ALTER TABLE dbo.invites ADD
        role         NVARCHAR(50)   NOT NULL CONSTRAINT df_invite_role DEFAULT 'staff'
                                    CONSTRAINT ck_invite_role CHECK (role IN ('staff', 'tenant')),
        room_id      NVARCHAR(36)   NULL REFERENCES dbo.rooms(id),
        bed_id       NVARCHAR(36)   NULL REFERENCES dbo.beds(id),
        rent_amount  DECIMAL(10, 2) NULL,
        move_in_date DATETIME2      NULL;

IF COL_LENGTH('dbo.users', 'session_version') IS NULL
    ALTER TABLE dbo.users ADD session_version INT NOT NULL CONSTRAINT df_session_version DEFAULT 1;

UPDATE dbo.tenants SET move_out_date = updated_at WHERE status = 'moved_out' AND move_out_date IS NULL;
GO
