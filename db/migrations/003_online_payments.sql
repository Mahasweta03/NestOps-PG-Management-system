-- ============================================================
-- Migration 003: online rent payments
--
-- Adds rent_payments.gateway_order_id and gateway_payment_id, both empty to begin
-- with. No existing values are changed. Safe to run again.
-- Select the NestOps database, then run it (SSMS, or sqlcmd -b -d <database> -i <file>).
-- ============================================================
SET QUOTED_IDENTIFIER ON; -- required for the filtered index
GO
IF OBJECT_ID('dbo.rent_payments') IS NULL
    THROW 50001, 'NestOps tables not found. Select the correct database first.', 1;

IF COL_LENGTH('dbo.rent_payments', 'gateway_order_id') IS NULL
    ALTER TABLE dbo.rent_payments ADD gateway_order_id NVARCHAR(64) NULL;
IF COL_LENGTH('dbo.rent_payments', 'gateway_payment_id') IS NULL
    ALTER TABLE dbo.rent_payments ADD gateway_payment_id NVARCHAR(64) NULL;
GO
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'uq_rent_gateway_order')
    CREATE UNIQUE INDEX uq_rent_gateway_order ON dbo.rent_payments(gateway_order_id) WHERE gateway_order_id IS NOT NULL;
GO
