import React from "react";
import { cn } from "@/lib/utils";

type BadgeVariant = "default" | "success" | "warning" | "danger" | "info" | "orange" | "purple";

interface BadgeProps {
  variant?: BadgeVariant;
  children: React.ReactNode;
  className?: string;
}

const variants: Record<BadgeVariant, string> = {
  default: "bg-slate-50 text-slate-700 ring-slate-500/20",
  success: "bg-green-50 text-green-700 ring-green-600/20",
  warning: "bg-amber-50 text-amber-800 ring-amber-600/25",
  danger: "bg-red-50 text-red-700 ring-red-600/20",
  info: "bg-sky-50 text-sky-700 ring-sky-600/20",
  orange: "bg-orange-50 text-orange-700 ring-orange-600/20",
  purple: "bg-purple-50 text-purple-700 ring-purple-600/20",
};

export function Badge({ variant = "default", children, className }: BadgeProps) {
  return (
    <span className={cn("badge", variants[variant], className)}>
      <span className="w-1.5 h-1.5 rounded-full bg-current" aria-hidden="true" />
      {children}
    </span>
  );
}

export function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string; variant: BadgeVariant }> = {
    // Tenant status
    pending: { label: "Pending", variant: "warning" },
    active: { label: "Active", variant: "success" },
    notice_period: { label: "Notice Period", variant: "orange" },
    moved_out: { label: "Moved Out", variant: "default" },
    // KYC status
    uploaded: { label: "Uploaded", variant: "info" },
    under_review: { label: "Under Review", variant: "warning" },
    verified: { label: "Verified", variant: "success" },
    rejected: { label: "Rejected", variant: "danger" },
    // Rent status
    paid: { label: "Paid", variant: "success" },
    overdue: { label: "Overdue", variant: "danger" },
    // Complaint status
    open: { label: "Open", variant: "info" },
    assigned: { label: "Assigned", variant: "purple" },
    in_progress: { label: "In Progress", variant: "warning" },
    resolved: { label: "Resolved", variant: "success" },
    closed: { label: "Closed", variant: "default" },
    // Visitor status
    approved: { label: "Approved", variant: "success" },
    checked_in: { label: "Checked In", variant: "info" },
    checked_out: { label: "Checked Out", variant: "default" },
    cancelled: { label: "Cancelled", variant: "default" },
    // Bed status
    available: { label: "Available", variant: "success" },
    occupied: { label: "Occupied", variant: "info" },
    maintenance: { label: "Maintenance", variant: "danger" },
    // Property status
    archived: { label: "Archived", variant: "default" },
    // Not uploaded
    not_uploaded: { label: "Not Uploaded", variant: "default" },
  };

  const item = map[status] || { label: status, variant: "default" as BadgeVariant };
  return <Badge variant={item.variant}>{item.label}</Badge>;
}

export function PriorityBadge({ priority }: { priority: string }) {
  const map: Record<string, { label: string; variant: BadgeVariant }> = {
    low: { label: "Low", variant: "default" },
    medium: { label: "Medium", variant: "warning" },
    high: { label: "High", variant: "orange" },
    critical: { label: "Critical", variant: "danger" },
  };
  const item = map[priority] || { label: priority, variant: "default" as BadgeVariant };
  return <Badge variant={item.variant}>{item.label}</Badge>;
}
