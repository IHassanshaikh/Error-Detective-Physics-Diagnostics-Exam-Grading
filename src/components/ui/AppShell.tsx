"use client";

import React from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LayoutDashboard,
  Upload,
  History,
  Dna,
  BookOpen,
  FileBarChart,
  Settings,
  ClipboardList,
  PlusSquare,
  BarChart3,
  LogOut,
  ScanSearch,
  Zap,
} from "lucide-react";
import type { UserRole } from "@/types";

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
}

const STUDENT_NAV: NavItem[] = [
  { href: "/student/dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" /> },
  { href: "/student/check", label: "Check Solution", icon: <Upload className="h-4 w-4" /> },
  { href: "/student/history", label: "My History", icon: <History className="h-4 w-4" /> },
  { href: "/student/mistake-profile", label: "Mistake DNA", icon: <Dna className="h-4 w-4" /> },
  { href: "/student/practice", label: "Practice", icon: <BookOpen className="h-4 w-4" /> },
  { href: "/student/reports", label: "Reports", icon: <FileBarChart className="h-4 w-4" /> },
  { href: "/student/settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
];

const EXAMINER_NAV: NavItem[] = [
  { href: "/examiner/dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" /> },
  { href: "/examiner/quick-check", label: "Quick Paper Check", icon: <Zap className="h-4 w-4" /> },
  { href: "/examiner/exams", label: "Examinations", icon: <ClipboardList className="h-4 w-4" /> },
  { href: "/examiner/exams/create", label: "Create Exam", icon: <PlusSquare className="h-4 w-4" /> },
  { href: "/examiner/analytics", label: "Analytics", icon: <BarChart3 className="h-4 w-4" /> },
  { href: "/examiner/settings", label: "Settings", icon: <Settings className="h-4 w-4" /> },
];

export function AppShell({
  role,
  userName,
  title,
  subtitle,
  actions,
  children,
}: {
  role: UserRole;
  userName?: string;
  title: string;
  subtitle?: string;
  actions?: React.ReactNode;
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const navItems = role === "EXAMINER" ? EXAMINER_NAV : STUDENT_NAV;

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
  }

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-[#17212B]">
      {/* Dark Charcoal Sidebar (#17232D) */}
      <aside className="w-60 shrink-0 bg-[#17232D] text-[#E4E8ED] flex flex-col border-r border-[#22313D]">
        <div className="px-5 py-5 border-b border-[#22313D] flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-[#1E293B] flex items-center justify-center text-white">
            <ScanSearch className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-bold tracking-tight text-white">Error Detective</div>
            <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#8FA0B2]">
              {role === "EXAMINER" ? "Examiner Suite" : "Student Lab"}
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {navItems.map((item) => {
            const active =
              pathname === item.href ||
              (item.href !== "/examiner/exams" && pathname.startsWith(item.href + "/"));
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm font-medium transition-colors ${
                  active
                    ? "bg-[#2B3B4B] text-white border border-[#3E5266]"
                    : "text-[#B5C2CF] hover:bg-[#22313D] hover:text-white"
                }`}
              >
                {item.icon}
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-3 border-t border-[#22313D]">
          <div className="px-3 py-2 mb-1 rounded-lg bg-[#22313D]">
            <div className="text-xs font-semibold text-white truncate">
              {userName || (role === "EXAMINER" ? "Examiner" : "Student")}
            </div>
            <div className="text-[11px] font-mono-tech text-[#8FA0B2]">
              {role}
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#B5C2CF] hover:bg-[#22313D] hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area (#F7F8FA) */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#E4E8ED] px-8 py-4 flex items-center justify-between gap-4">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-[#17212B]">{title}</h1>
            {subtitle && (
              <p className="text-xs text-[#697586] mt-0.5">{subtitle}</p>
            )}
          </div>
          {actions && <div className="flex items-center gap-3">{actions}</div>}
        </header>

        <main className="flex-1 p-8 max-w-[1440px] w-full mx-auto">
          {children}
        </main>
      </div>
    </div>
  );
}
