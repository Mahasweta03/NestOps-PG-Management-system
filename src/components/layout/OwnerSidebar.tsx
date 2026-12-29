"use client";
import {
  LayoutDashboard, Home, BedDouble, Users, ShieldCheck, CreditCard, MessageSquare,
  Receipt, UserCheck, Bell, BarChart3, Settings, Shield,
} from "lucide-react";
import { Sidebar, type NavGroup, type SidebarProps } from "@/components/layout/Sidebar";

const groups: NavGroup[] = [
  { items: [
    { href: "/owner/dashboard", icon: LayoutDashboard, label: "Dashboard" },
    { href: "/owner/analytics", icon: BarChart3, label: "Reports & Analytics" },
  ] },
  { title: "Property", items: [
    { href: "/owner/properties", icon: Home, label: "Properties" },
    { href: "/owner/rooms", icon: BedDouble, label: "Rooms & Beds" },
  ] },
  { title: "People", items: [
    { href: "/owner/tenants", icon: Users, label: "Tenants" },
    { href: "/owner/kyc", icon: ShieldCheck, label: "KYC Verification" },
    { href: "/owner/staff", icon: Shield, label: "Staff" },
    { href: "/owner/visitors", icon: UserCheck, label: "Visitors" },
  ] },
  { title: "Money", items: [
    { href: "/owner/rent", icon: CreditCard, label: "Rent Management" },
    { href: "/owner/expenses", icon: Receipt, label: "Expenses" },
  ] },
  { title: "Support", items: [
    { href: "/owner/complaints", icon: MessageSquare, label: "Complaints" },
    { href: "/owner/notices", icon: Bell, label: "Notices" },
    { href: "/owner/settings", icon: Settings, label: "Settings" },
  ] },
];

export function OwnerSidebar(props: SidebarProps) {
  return <Sidebar {...props} groups={groups} portal="Owner portal" roleLabel="PG Owner" />;
}
