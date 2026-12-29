"use client";
import { LayoutDashboard, User, ShieldCheck, CreditCard, MessageSquare, UserCheck, Bell } from "lucide-react";
import { Sidebar, type NavGroup, type SidebarProps } from "@/components/layout/Sidebar";

const groups: NavGroup[] = [{ items: [
  { href: "/tenant/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { href: "/tenant/rent", icon: CreditCard, label: "Rent" },
  { href: "/tenant/complaints", icon: MessageSquare, label: "Complaints" },
  { href: "/tenant/visitors", icon: UserCheck, label: "Visitors" },
  { href: "/tenant/notices", icon: Bell, label: "Notices" },
  { href: "/tenant/kyc", icon: ShieldCheck, label: "KYC Documents" },
  { href: "/tenant/profile", icon: User, label: "My Profile" },
] }];

export function TenantSidebar(props: SidebarProps) {
  return <Sidebar {...props} groups={groups} portal="Tenant portal" roleLabel="Tenant" />;
}
