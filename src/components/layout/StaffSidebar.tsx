"use client";
import { LayoutDashboard, UserCheck, QrCode, Bell, Settings } from "lucide-react";
import { Sidebar, type NavGroup, type SidebarProps } from "@/components/layout/Sidebar";

const groups: NavGroup[] = [{ items: [
  { href: "/staff/dashboard", icon: LayoutDashboard, label: "Dashboard" },
  { href: "/staff/gate", icon: QrCode, label: "Gate Check" },
  { href: "/staff/visitors", icon: UserCheck, label: "Visitor Management" },
  { href: "/staff/notices", icon: Bell, label: "Notices" },
  { href: "/staff/settings", icon: Settings, label: "Settings" },
] }];

export function StaffSidebar(props: SidebarProps) {
  return <Sidebar {...props} groups={groups} portal="Staff portal" roleLabel="Staff / Security" />;
}
