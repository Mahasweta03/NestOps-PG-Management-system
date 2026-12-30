-- ============================================================
-- NestOps PG Management System - MSSQL Database Setup Script
-- Run this script in SQL Server Management Studio (SSMS)
-- Server: localhost
-- ============================================================

-- Step 1: Create database if it doesn't exist
IF NOT EXISTS (SELECT name FROM sys.databases WHERE name = 'nestops_db')
BEGIN
    CREATE DATABASE nestops_db;
    PRINT 'Database nestops_db created successfully.';
END
ELSE
BEGIN
    PRINT 'Database nestops_db already exists.';
END
GO

USE nestops_db;
GO

-- Required for the filtered index on tenants (sqlcmd turns this off by default).
SET QUOTED_IDENTIFIER ON;
GO

-- ─── Users ───────────────────────────────────────────────────────────────────
-- role: 'owner' | 'tenant' | 'staff'
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'users')
BEGIN
    CREATE TABLE users (
        id              NVARCHAR(36)  NOT NULL PRIMARY KEY,
        email           NVARCHAR(255) NOT NULL UNIQUE,
        password_hash   NVARCHAR(255) NOT NULL,
        role            NVARCHAR(50)  NOT NULL CHECK (role IN ('owner', 'tenant', 'staff')),
        is_active       BIT           NOT NULL DEFAULT 1,
        google_sub      NVARCHAR(255) NULL, -- not used: Google sign-in was removed
        session_version INT           NOT NULL CONSTRAINT df_session_version DEFAULT 1, -- raising it signs the person out everywhere
        created_at      DATETIME2     NOT NULL DEFAULT GETDATE(),
        updated_at      DATETIME2     NOT NULL DEFAULT GETDATE()
    );
    CREATE UNIQUE INDEX uq_users_google_sub ON users(google_sub) WHERE google_sub IS NOT NULL;
    PRINT 'Table [users] created.';
END
GO

-- ─── Role profiles ──────────────────────────────────────────────────────────
-- Authentication remains in users; profile fields live in the role table.
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'owners')
BEGIN
    CREATE TABLE owners (
        user_id     NVARCHAR(36)  NOT NULL PRIMARY KEY REFERENCES users(id),
        name        NVARCHAR(255) NOT NULL,
        phone       NVARCHAR(50)  NULL,
        auto_rent    BIT          NOT NULL DEFAULT 1, -- create rent records every month
        rent_due_day INT          NOT NULL DEFAULT 5 CHECK (rent_due_day BETWEEN 1 AND 28),
        created_at  DATETIME2     NOT NULL DEFAULT GETDATE(),
        updated_at  DATETIME2     NOT NULL DEFAULT GETDATE()
    );
END
GO

IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'staff')
BEGIN
    CREATE TABLE staff (
        user_id     NVARCHAR(36)  NOT NULL PRIMARY KEY REFERENCES users(id),
        name        NVARCHAR(255) NOT NULL,
        phone       NVARCHAR(50)  NULL,
        created_at  DATETIME2     NOT NULL DEFAULT GETDATE(),
        updated_at  DATETIME2     NOT NULL DEFAULT GETDATE()
    );
END
GO

-- Existing installations: copy old owner/staff profiles before removing
-- role-specific columns from users without deleting accounts.
IF COL_LENGTH('users', 'name') IS NOT NULL
BEGIN
    EXEC sp_executesql N'INSERT INTO owners (user_id, name, phone)
        SELECT u.id, u.name, u.phone FROM users u
        WHERE u.role = ''owner'' AND NOT EXISTS (SELECT 1 FROM owners o WHERE o.user_id = u.id)';
    EXEC sp_executesql N'INSERT INTO staff (user_id, name, phone)
        SELECT u.id, u.name, u.phone FROM users u
        WHERE u.role = ''staff'' AND NOT EXISTS (SELECT 1 FROM staff s WHERE s.user_id = u.id)';
END
GO

-- ─── Properties ──────────────────────────────────────────────────────────────
-- status: 'active' | 'archived'
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'properties')
BEGIN
    CREATE TABLE properties (
        id          NVARCHAR(36)   NOT NULL PRIMARY KEY,
        owner_id    NVARCHAR(36)   NOT NULL REFERENCES owners(user_id),
        name        NVARCHAR(255)  NOT NULL,
        address     NVARCHAR(500)  NOT NULL,
        city        NVARCHAR(100)  NOT NULL,
        state       NVARCHAR(100)  NOT NULL,
        pincode     NVARCHAR(20)   NOT NULL,
        description NVARCHAR(1000) NULL,
        status      NVARCHAR(50)   NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'archived')),
        created_at  DATETIME2      NOT NULL DEFAULT GETDATE(),
        updated_at  DATETIME2      NOT NULL DEFAULT GETDATE()
    );
    CREATE INDEX idx_properties_owner ON properties(owner_id);
    PRINT 'Table [properties] created.';
END
GO

-- The property a staff member works at; an owner assigns it.
IF COL_LENGTH('dbo.staff', 'property_id') IS NULL
    ALTER TABLE dbo.staff ADD property_id NVARCHAR(36) NULL REFERENCES dbo.properties(id);
GO

-- ─── Rooms ───────────────────────────────────────────────────────────────────
-- type: 'single' | 'double' | 'triple' | 'dormitory'
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'rooms')
BEGIN
    CREATE TABLE rooms (
        id            NVARCHAR(36)    NOT NULL PRIMARY KEY,
        property_id   NVARCHAR(36)    NOT NULL REFERENCES properties(id),
        room_number   NVARCHAR(50)    NOT NULL,
        floor         INT             NOT NULL DEFAULT 1,
        type          NVARCHAR(50)    NOT NULL DEFAULT 'double' CHECK (type IN ('single', 'double', 'triple', 'dormitory')),
        capacity      INT             NOT NULL DEFAULT 2,
        monthly_rent  DECIMAL(10, 2)  NOT NULL,
        description   NVARCHAR(1000)  NULL,
        is_active     BIT             NOT NULL DEFAULT 1,
        created_at    DATETIME2       NOT NULL DEFAULT GETDATE(),
        updated_at    DATETIME2       NOT NULL DEFAULT GETDATE()
    );
    CREATE INDEX idx_rooms_property ON rooms(property_id);
    PRINT 'Table [rooms] created.';
END
GO

-- ─── Beds ────────────────────────────────────────────────────────────────────
-- status: 'available' | 'occupied' | 'maintenance'
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'beds')
BEGIN
    CREATE TABLE beds (
        id          NVARCHAR(36) NOT NULL PRIMARY KEY,
        room_id     NVARCHAR(36) NOT NULL REFERENCES rooms(id),
        bed_number  INT          NOT NULL,
        status      NVARCHAR(50) NOT NULL DEFAULT 'available' CHECK (status IN ('available', 'occupied', 'maintenance')),
        created_at  DATETIME2    NOT NULL DEFAULT GETDATE(),
        updated_at  DATETIME2    NOT NULL DEFAULT GETDATE(),
        CONSTRAINT uq_bed_room UNIQUE (room_id, bed_number)
    );
    CREATE INDEX idx_beds_room ON beds(room_id);
    PRINT 'Table [beds] created.';
END
GO

-- ─── Tenants ─────────────────────────────────────────────────────────────────
-- status: 'pending' | 'active' | 'notice_period' | 'moved_out'
-- tenant_number is the Tenant ID people see: year of joining and a serial, such as 20260001.
IF OBJECT_ID('dbo.tenant_number_seq') IS NULL
    CREATE SEQUENCE dbo.tenant_number_seq AS INT START WITH 1;
GO
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'tenants')
BEGIN
    CREATE TABLE tenants (
        id                         NVARCHAR(36)   NOT NULL PRIMARY KEY,
        tenant_number              INT            NOT NULL CONSTRAINT df_tenant_number DEFAULT (YEAR(GETDATE()) * 10000 + NEXT VALUE FOR dbo.tenant_number_seq)
                                                  CONSTRAINT uq_tenant_number UNIQUE,
        user_id                    NVARCHAR(36)   NOT NULL UNIQUE REFERENCES users(id),
        name                       NVARCHAR(255)  NOT NULL,
        phone                      NVARCHAR(50)   NULL,
        property_id                NVARCHAR(36)   NULL REFERENCES properties(id),
        room_id                    NVARCHAR(36)   NULL REFERENCES rooms(id),
        bed_id                     NVARCHAR(36)   NULL REFERENCES beds(id),
        date_of_birth              NVARCHAR(20)   NULL,
        emergency_contact_name     NVARCHAR(255)  NULL,
        emergency_contact_phone    NVARCHAR(50)   NULL,
        emergency_contact_relation NVARCHAR(100)  NULL,
        move_in_date               DATETIME2      NULL,
        move_out_date              DATETIME2      NULL,
        rent_amount                DECIMAL(10, 2) NULL,
        status                     NVARCHAR(50)   NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'active', 'notice_period', 'moved_out')),
        created_at                 DATETIME2      NOT NULL DEFAULT GETDATE(),
        updated_at                 DATETIME2      NOT NULL DEFAULT GETDATE()
    );
    CREATE INDEX idx_tenants_property ON tenants(property_id);
    CREATE INDEX idx_tenants_room ON tenants(room_id);
    PRINT 'Table [tenants] created.';
END
GO

-- SQL Server treats NULL as a value in a normal unique constraint. Keep bed
-- assignments unique while allowing multiple unassigned tenant accounts.
DECLARE @bedConstraint NVARCHAR(128);
SELECT TOP 1 @bedConstraint = kc.name
FROM sys.key_constraints kc
JOIN sys.index_columns ic ON ic.object_id = kc.parent_object_id AND ic.index_id = kc.unique_index_id
JOIN sys.columns c ON c.object_id = ic.object_id AND c.column_id = ic.column_id
WHERE kc.parent_object_id = OBJECT_ID('tenants') AND kc.type = 'UQ' AND c.name = 'bed_id';
IF @bedConstraint IS NOT NULL
    EXEC('ALTER TABLE tenants DROP CONSTRAINT [' + @bedConstraint + ']');
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE object_id = OBJECT_ID('tenants') AND name = 'uq_tenant_bed')
    CREATE UNIQUE INDEX uq_tenant_bed ON tenants(bed_id) WHERE bed_id IS NOT NULL;
GO

-- Existing installations: move tenant profile fields out of users.
IF COL_LENGTH('tenants', 'name') IS NULL ALTER TABLE tenants ADD name NVARCHAR(255) NULL;
IF COL_LENGTH('tenants', 'phone') IS NULL ALTER TABLE tenants ADD phone NVARCHAR(50) NULL;
IF COL_LENGTH('users', 'name') IS NOT NULL
BEGIN
    EXEC sp_executesql N'UPDATE t SET name = u.name, phone = u.phone
        FROM tenants t INNER JOIN users u ON u.id = t.user_id
        WHERE t.name IS NULL';
    ALTER TABLE users DROP COLUMN name;
    ALTER TABLE users DROP COLUMN phone;
END
GO

-- ─── KYC Documents ───────────────────────────────────────────────────────────
-- doc_type: 'government_id' | 'pan' | 'address_proof' | 'photograph'
-- status:   'uploaded' | 'under_review' | 'verified' | 'rejected'
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'kyc_documents')
BEGIN
    CREATE TABLE kyc_documents (
        id                NVARCHAR(36)  NOT NULL PRIMARY KEY,
        tenant_id         NVARCHAR(36)  NOT NULL REFERENCES tenants(id),
        doc_type          NVARCHAR(50)  NOT NULL CHECK (doc_type IN ('government_id', 'pan', 'address_proof', 'photograph')),
        file_name         NVARCHAR(255) NOT NULL,
        file_size         INT           NOT NULL,
        mime_type         NVARCHAR(100) NOT NULL,
        storage_path      NVARCHAR(500) NOT NULL,
        status            NVARCHAR(50)  NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'under_review', 'verified', 'rejected')),
        rejection_reason  NVARCHAR(500) NULL,
        verified_by_id    NVARCHAR(36)  NULL REFERENCES users(id),
        verified_at       DATETIME2     NULL,
        created_at        DATETIME2     NOT NULL DEFAULT GETDATE(),
        updated_at        DATETIME2     NOT NULL DEFAULT GETDATE()
    );
    CREATE INDEX idx_kyc_tenant ON kyc_documents(tenant_id);
    PRINT 'Table [kyc_documents] created.';
END
GO

-- ─── Rent Payments ───────────────────────────────────────────────────────────
-- payment_method: 'cash' | 'upi' | 'bank_transfer' | 'cheque' | 'other'
-- status: 'pending' | 'paid' | 'overdue'
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'rent_payments')
BEGIN
    CREATE TABLE rent_payments (
        id              NVARCHAR(36)   NOT NULL PRIMARY KEY,
        tenant_id       NVARCHAR(36)   NOT NULL REFERENCES tenants(id),
        property_id     NVARCHAR(36)   NOT NULL REFERENCES properties(id),
        room_id         NVARCHAR(36)   NOT NULL REFERENCES rooms(id),
        amount          DECIMAL(10, 2) NOT NULL,
        due_date        DATETIME2      NOT NULL,
        paid_date       DATETIME2      NULL,
        payment_method  NVARCHAR(50)   NULL CHECK (payment_method IN ('cash', 'upi', 'bank_transfer', 'cheque', 'other')),
        status          NVARCHAR(50)   NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'overdue')),
        notes           NVARCHAR(1000) NULL,
        month           INT            NOT NULL,
        year            INT            NOT NULL,
        gateway_order_id   NVARCHAR(64) NULL, -- Razorpay order and payment, for rent paid online
        gateway_payment_id NVARCHAR(64) NULL,
        created_at      DATETIME2      NOT NULL DEFAULT GETDATE(),
        updated_at      DATETIME2      NOT NULL DEFAULT GETDATE()
    );
    CREATE INDEX idx_rent_tenant   ON rent_payments(tenant_id);
    CREATE INDEX idx_rent_property ON rent_payments(property_id);
    CREATE UNIQUE INDEX uq_rent_tenant_month ON rent_payments(tenant_id, year, month);
    CREATE UNIQUE INDEX uq_rent_gateway_order ON rent_payments(gateway_order_id) WHERE gateway_order_id IS NOT NULL;
    PRINT 'Table [rent_payments] created.';
END
GO

-- ─── Complaints ───────────────────────────────────────────────────────────────
-- category: 'electrical' | 'plumbing' | 'cleaning' | 'internet' | 'furniture' | 'other'
-- priority: 'low' | 'medium' | 'high' | 'critical'
-- status:   'open' | 'assigned' | 'in_progress' | 'resolved' | 'closed'
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'complaints')
BEGIN
    CREATE TABLE complaints (
        id                NVARCHAR(36)   NOT NULL PRIMARY KEY,
        tenant_id         NVARCHAR(36)   NOT NULL REFERENCES tenants(id),
        property_id       NVARCHAR(36)   NOT NULL REFERENCES properties(id),
        room_id           NVARCHAR(36)   NULL REFERENCES rooms(id),
        category          NVARCHAR(50)   NOT NULL CHECK (category IN ('electrical', 'plumbing', 'cleaning', 'internet', 'furniture', 'other')),
        priority          NVARCHAR(50)   NOT NULL DEFAULT 'medium' CHECK (priority IN ('low', 'medium', 'high', 'critical')),
        title             NVARCHAR(255)  NOT NULL,
        description       NVARCHAR(2000) NOT NULL,
        status            NVARCHAR(50)   NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'assigned', 'in_progress', 'resolved', 'closed')),
        assigned_to_id    NVARCHAR(36)   NULL REFERENCES staff(user_id),
        resolution_notes  NVARCHAR(2000) NULL,
        resolved_at       DATETIME2      NULL,
        created_at        DATETIME2      NOT NULL DEFAULT GETDATE(),
        updated_at        DATETIME2      NOT NULL DEFAULT GETDATE()
    );
    CREATE INDEX idx_complaints_tenant   ON complaints(tenant_id);
    CREATE INDEX idx_complaints_property ON complaints(property_id);
    PRINT 'Table [complaints] created.';
END
GO

-- ─── Expenses ─────────────────────────────────────────────────────────────────
-- category: 'electricity' | 'water' | 'maintenance' | 'cleaning' | 'internet' | 'staff' | 'other'
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'expenses')
BEGIN
    CREATE TABLE expenses (
        id          NVARCHAR(36)   NOT NULL PRIMARY KEY,
        property_id NVARCHAR(36)   NOT NULL REFERENCES properties(id),
        owner_id    NVARCHAR(36)   NOT NULL REFERENCES owners(user_id),
        category    NVARCHAR(50)   NOT NULL CHECK (category IN ('electricity', 'water', 'maintenance', 'cleaning', 'internet', 'staff', 'other')),
        amount      DECIMAL(10, 2) NOT NULL,
        description NVARCHAR(1000) NOT NULL,
        date        DATETIME2      NOT NULL,
        created_at  DATETIME2      NOT NULL DEFAULT GETDATE(),
        updated_at  DATETIME2      NOT NULL DEFAULT GETDATE()
    );
    CREATE INDEX idx_expenses_property ON expenses(property_id);
    PRINT 'Table [expenses] created.';
END
GO

-- ─── Visitors ─────────────────────────────────────────────────────────────────
-- status: 'pending' | 'approved' | 'rejected' | 'checked_in' | 'checked_out'
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'visitors')
BEGIN
    CREATE TABLE visitors (
        id              NVARCHAR(36)  NOT NULL PRIMARY KEY,
        tenant_id       NVARCHAR(36)  NOT NULL REFERENCES tenants(id),
        property_id     NVARCHAR(36)  NOT NULL REFERENCES properties(id),
        visitor_name    NVARCHAR(255) NOT NULL,
        visitor_phone   NVARCHAR(50)  NOT NULL,
        purpose         NVARCHAR(500) NOT NULL,
        expected_date   DATETIME2     NOT NULL,
        expected_time   NVARCHAR(50)  NULL,
        status          NVARCHAR(50)  NOT NULL DEFAULT 'pending' CONSTRAINT ck_visitor_status CHECK (status IN ('pending', 'approved', 'rejected', 'checked_in', 'checked_out', 'cancelled')),
        approved_by_id  NVARCHAR(36)  NULL REFERENCES users(id), -- owner or staff
        check_in_time   DATETIME2     NULL,
        check_out_time  DATETIME2     NULL,
        notes           NVARCHAR(1000) NULL,
        pass_token      CHAR(32)      NULL, -- gate pass: in the QR code and link
        pass_code       CHAR(6)       NULL, -- gate pass: typed by the guard
        created_at      DATETIME2     NOT NULL DEFAULT GETDATE(),
        updated_at      DATETIME2     NOT NULL DEFAULT GETDATE()
    );
    CREATE UNIQUE INDEX uq_visitor_pass_token ON visitors(pass_token) WHERE pass_token IS NOT NULL;
    CREATE UNIQUE INDEX uq_visitor_pass_code ON visitors(property_id, pass_code) WHERE pass_code IS NOT NULL;
    CREATE INDEX idx_visitors_tenant   ON visitors(tenant_id);
    CREATE INDEX idx_visitors_property ON visitors(property_id);
    PRINT 'Table [visitors] created.';
END
GO

-- ─── Notices ──────────────────────────────────────────────────────────────────
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'notices')
BEGIN
    CREATE TABLE notices (
        id           NVARCHAR(36)   NOT NULL PRIMARY KEY,
        property_id  NVARCHAR(36)   NULL REFERENCES properties(id),
        owner_id     NVARCHAR(36)   NOT NULL REFERENCES owners(user_id),
        title        NVARCHAR(255)  NOT NULL,
        description  NVARCHAR(2000) NOT NULL,
        publish_date DATETIME2      NOT NULL,
        expiry_date  DATETIME2      NULL,
        is_global    BIT            NOT NULL DEFAULT 0,
        created_at   DATETIME2      NOT NULL DEFAULT GETDATE(),
        updated_at   DATETIME2      NOT NULL DEFAULT GETDATE()
    );
    PRINT 'Table [notices] created.';
END
GO

-- ─── Notification preferences ─────────────────────────────────────────────────
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'notification_preferences')
BEGIN
    CREATE TABLE notification_preferences (
        user_id     NVARCHAR(36)  NOT NULL PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
        complaints  BIT           NOT NULL DEFAULT 1,
        rent        BIT           NOT NULL DEFAULT 1,
        kyc         BIT           NOT NULL DEFAULT 1,
        visitors    BIT           NOT NULL DEFAULT 1,
        updated_at  DATETIME2     NOT NULL DEFAULT GETDATE()
    );
    PRINT 'Table [notification_preferences] created.';
END
GO

-- ─── Password reset links ────────────────────────────────────────────────────
IF NOT EXISTS (SELECT * FROM sys.tables WHERE name = 'password_reset_tokens')
BEGIN
    CREATE TABLE password_reset_tokens (
        token_hash  CHAR(64)      NOT NULL PRIMARY KEY, -- SHA-256; the token itself is only in the email
        user_id     NVARCHAR(36)  NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        expires_at  DATETIME2     NOT NULL,
        created_at  DATETIME2     NOT NULL DEFAULT GETDATE()
    );
    PRINT 'Table [password_reset_tokens] created.';
END
GO

-- ─── Notifications ───────────────────────────────────────────────────────────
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
GO

-- ─── Invites for staff and tenants ───────────────────────────────────────────
IF OBJECT_ID('dbo.invites') IS NULL
    CREATE TABLE dbo.invites (
        id          NVARCHAR(36)   NOT NULL PRIMARY KEY,
        token_hash  CHAR(64)       NOT NULL UNIQUE, -- SHA-256; the token itself is only in the email
        email       NVARCHAR(255)  NOT NULL,
        name        NVARCHAR(255)  NOT NULL,
        property_id NVARCHAR(36)   NOT NULL REFERENCES dbo.properties(id) ON DELETE CASCADE,
        expires_at  DATETIME2      NOT NULL,
        created_at  DATETIME2      NOT NULL DEFAULT SYSUTCDATETIME(),
        role         NVARCHAR(50)   NOT NULL CONSTRAINT df_invite_role DEFAULT 'staff'
                                    CONSTRAINT ck_invite_role CHECK (role IN ('staff', 'tenant')),
        room_id      NVARCHAR(36)   NULL REFERENCES dbo.rooms(id), -- the last four are for tenants
        bed_id       NVARCHAR(36)   NULL REFERENCES dbo.beds(id),
        rent_amount  DECIMAL(10, 2) NULL,
        move_in_date DATETIME2      NULL,
        INDEX idx_staff_invites_email (email)
    );
GO

-- ─── Done ─────────────────────────────────────────────────────────────────────
PRINT '====================================================';
PRINT 'NestOps DB setup complete! All tables are ready.';
PRINT '====================================================';
GO
