// ─────────────────────────────────────────────────────────────────────────────
// TypeScript row types matching the MSSQL tables defined in db/setup.sql
// These replace drizzle-orm schema — no ORM, just plain TypeScript interfaces.
// ─────────────────────────────────────────────────────────────────────────────

export type UserRole = "owner" | "tenant" | "staff";
export type PropertyStatus = "active" | "archived";
export type RoomType = "single" | "double" | "triple" | "dormitory";
export type BedStatus = "available" | "occupied" | "maintenance";
export type TenantStatus = "pending" | "active" | "notice_period" | "moved_out";
export type KycDocType = "government_id" | "pan" | "address_proof" | "photograph";
export type KycStatus = "uploaded" | "under_review" | "verified" | "rejected";
export type RentStatus = "pending" | "paid" | "overdue";
export type ComplaintCategory = "electrical" | "plumbing" | "cleaning" | "internet" | "furniture" | "other";
export type ComplaintPriority = "low" | "medium" | "high" | "critical";
export type ComplaintStatus = "open" | "assigned" | "in_progress" | "resolved" | "closed";
export type ExpenseCategory = "electricity" | "water" | "maintenance" | "cleaning" | "internet" | "staff" | "other";
export type VisitorStatus = "pending" | "approved" | "rejected" | "checked_in" | "checked_out" | "cancelled";
export type PaymentMethod = "cash" | "upi" | "bank_transfer" | "cheque" | "other";

export interface User {
  id: string;
  email: string;
  password_hash: string;
  role: UserRole;
  is_active: boolean;
  session_version: number;
  created_at: Date;
  updated_at: Date;
}

export interface AuthUser extends User {
  /** A tenant whose 30 days after moving out are over. */
  access_ended: boolean;
  name: string;
  phone: string | null;
}

export interface Owner { user_id: string; name: string; phone: string | null; created_at: Date; updated_at: Date; }
export interface Staff { user_id: string; name: string; phone: string | null; created_at: Date; updated_at: Date; }

export interface Property {
  id: string;
  owner_id: string;
  name: string;
  address: string;
  city: string;
  state: string;
  pincode: string;
  description: string | null;
  status: PropertyStatus;
  created_at: Date;
  updated_at: Date;
}

export interface Room {
  id: string;
  property_id: string;
  room_number: string;
  floor: number;
  type: RoomType;
  capacity: number;
  monthly_rent: string;
  description: string | null;
  is_active: boolean;
  created_at: Date;
  updated_at: Date;
}

export interface Bed {
  id: string;
  room_id: string;
  bed_number: number;
  status: BedStatus;
  created_at: Date;
  updated_at: Date;
}

export interface Tenant {
  id: string;
  /** The Tenant ID people see, such as 20260001. */
  tenant_number: number;
  user_id: string;
  property_id: string | null;
  room_id: string | null;
  bed_id: string | null;
  date_of_birth: string | null;
  emergency_contact_name: string | null;
  emergency_contact_phone: string | null;
  emergency_contact_relation: string | null;
  move_in_date: Date | null;
  move_out_date: Date | null;
  rent_amount: string | null;
  status: TenantStatus;
  created_at: Date;
  updated_at: Date;
}

export interface KycDocument {
  id: string;
  tenant_id: string;
  doc_type: KycDocType;
  file_name: string;
  file_size: number;
  mime_type: string;
  storage_path: string;
  status: KycStatus;
  rejection_reason: string | null;
  verified_by_id: string | null;
  verified_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface RentPayment {
  id: string;
  tenant_id: string;
  property_id: string;
  room_id: string;
  amount: string;
  due_date: Date;
  paid_date: Date | null;
  payment_method: PaymentMethod | null;
  status: RentStatus;
  notes: string | null;
  month: number;
  year: number;
  gateway_order_id: string | null;
  gateway_payment_id: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface Complaint {
  id: string;
  tenant_id: string;
  property_id: string;
  room_id: string | null;
  category: ComplaintCategory;
  priority: ComplaintPriority;
  title: string;
  description: string;
  status: ComplaintStatus;
  assigned_to_id: string | null;
  resolution_notes: string | null;
  resolved_at: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface Expense {
  id: string;
  property_id: string;
  owner_id: string;
  category: ExpenseCategory;
  amount: string;
  description: string;
  date: Date;
  created_at: Date;
  updated_at: Date;
}

export interface Visitor {
  id: string;
  tenant_id: string;
  property_id: string;
  visitor_name: string;
  visitor_phone: string;
  purpose: string;
  expected_date: Date;
  expected_time: string | null;
  status: VisitorStatus;
  approved_by_id: string | null;
  check_in_time: Date | null;
  check_out_time: Date | null;
  notes: string | null;
  created_at: Date;
  updated_at: Date;
}

export interface Notice {
  id: string;
  property_id: string | null;
  owner_id: string;
  title: string;
  description: string;
  publish_date: Date;
  expiry_date: Date | null;
  is_global: boolean;
  created_at: Date;
  updated_at: Date;
}

type SqlTable = { sqlName: string; columns: Record<string, { table: SqlTable; sqlName: string; property: string }>; [key: string]: any };

function table(sqlName: string, columns: Record<string, string>): SqlTable {
  const result = { sqlName, columns: {} as SqlTable["columns"] };
  for (const [property, sqlColumn] of Object.entries(columns)) {
    const column = { table: result, sqlName: sqlColumn, property };
    result.columns[property] = column;
    (result as SqlTable)[property] = column;
  }
  return result;
}

export const users = table("users", { id: "id", email: "email", passwordHash: "password_hash", role: "role", isActive: "is_active", createdAt: "created_at", updatedAt: "updated_at" });
export const owners = table("owners", { userId: "user_id", name: "name", phone: "phone", createdAt: "created_at", updatedAt: "updated_at" });
export const staff = table("staff", { userId: "user_id", name: "name", phone: "phone", propertyId: "property_id", createdAt: "created_at", updatedAt: "updated_at" });
export const properties = table("properties", { id: "id", ownerId: "owner_id", name: "name", address: "address", city: "city", state: "state", pincode: "pincode", description: "description", status: "status", createdAt: "created_at", updatedAt: "updated_at" });
export const rooms = table("rooms", { id: "id", propertyId: "property_id", roomNumber: "room_number", floor: "floor", type: "type", capacity: "capacity", monthlyRent: "monthly_rent", description: "description", isActive: "is_active", createdAt: "created_at", updatedAt: "updated_at" });
export const beds = table("beds", { id: "id", roomId: "room_id", bedNumber: "bed_number", status: "status", createdAt: "created_at", updatedAt: "updated_at" });
export const tenants = table("tenants", { id: "id", tenantNumber: "tenant_number", userId: "user_id", name: "name", phone: "phone", propertyId: "property_id", roomId: "room_id", bedId: "bed_id", dateOfBirth: "date_of_birth", emergencyContactName: "emergency_contact_name", emergencyContactPhone: "emergency_contact_phone", emergencyContactRelation: "emergency_contact_relation", moveInDate: "move_in_date", moveOutDate: "move_out_date", rentAmount: "rent_amount", status: "status", createdAt: "created_at", updatedAt: "updated_at" });
export const kycDocuments = table("kyc_documents", { id: "id", tenantId: "tenant_id", docType: "doc_type", fileName: "file_name", fileSize: "file_size", mimeType: "mime_type", storagePath: "storage_path", status: "status", rejectionReason: "rejection_reason", verifiedById: "verified_by_id", verifiedAt: "verified_at", createdAt: "created_at", updatedAt: "updated_at" });
export const rentPayments = table("rent_payments", { id: "id", tenantId: "tenant_id", propertyId: "property_id", roomId: "room_id", amount: "amount", dueDate: "due_date", paidDate: "paid_date", paymentMethod: "payment_method", status: "status", notes: "notes", month: "month", year: "year", gatewayOrderId: "gateway_order_id", gatewayPaymentId: "gateway_payment_id", createdAt: "created_at", updatedAt: "updated_at" });
export const complaints = table("complaints", { id: "id", tenantId: "tenant_id", propertyId: "property_id", roomId: "room_id", category: "category", priority: "priority", title: "title", description: "description", status: "status", assignedToId: "assigned_to_id", resolutionNotes: "resolution_notes", resolvedAt: "resolved_at", createdAt: "created_at", updatedAt: "updated_at" });
export const expenses = table("expenses", { id: "id", propertyId: "property_id", ownerId: "owner_id", category: "category", amount: "amount", description: "description", date: "date", createdAt: "created_at", updatedAt: "updated_at" });
export const visitors = table("visitors", { id: "id", tenantId: "tenant_id", propertyId: "property_id", visitorName: "visitor_name", visitorPhone: "visitor_phone", purpose: "purpose", expectedDate: "expected_date", expectedTime: "expected_time", status: "status", approvedById: "approved_by_id", checkInTime: "check_in_time", checkOutTime: "check_out_time", notes: "notes", createdAt: "created_at", updatedAt: "updated_at" });
export const notices = table("notices", { id: "id", propertyId: "property_id", ownerId: "owner_id", title: "title", description: "description", publishDate: "publish_date", expiryDate: "expiry_date", isGlobal: "is_global", createdAt: "created_at", updatedAt: "updated_at" });
