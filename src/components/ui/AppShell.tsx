"use client";

import React, { useEffect, useState } from "react";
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
  Menu,
  X,
} from "lucide-react";
import type { UserRole } from "@/types";

interface NavItem {
  href: string;
  label: string;
  icon: React.ReactNode;
}

const STUDENT_NAV: NavItem[] = [
  { href: "/student/dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> },
  { href: "/student/check", label: "Check Solution", icon: <Upload className="h-4 w-4" aria-hidden="true" /> },
  { href: "/student/history", label: "My History", icon: <History className="h-4 w-4" aria-hidden="true" /> },
  { href: "/student/mistake-profile", label: "Mistake DNA", icon: <Dna className="h-4 w-4" aria-hidden="true" /> },
  { href: "/student/practice", label: "Practice", icon: <BookOpen className="h-4 w-4" aria-hidden="true" /> },
  { href: "/student/reports", label: "Reports", icon: <FileBarChart className="h-4 w-4" aria-hidden="true" /> },
  { href: "/student/settings", label: "Settings", icon: <Settings className="h-4 w-4" aria-hidden="true" /> },
];

const EXAMINER_NAV: NavItem[] = [
  { href: "/examiner/dashboard", label: "Dashboard", icon: <LayoutDashboard className="h-4 w-4" aria-hidden="true" /> },
  { href: "/examiner/quick-check", label: "Quick Paper Check", icon: <Zap className="h-4 w-4" aria-hidden="true" /> },
  { href: "/examiner/exams", label: "Examinations", icon: <ClipboardList className="h-4 w-4" aria-hidden="true" /> },
  { href: "/examiner/exams/create", label: "Create Exam", icon: <PlusSquare className="h-4 w-4" aria-hidden="true" /> },
  { href: "/examiner/analytics", label: "Analytics", icon: <BarChart3 className="h-4 w-4" aria-hidden="true" /> },
  { href: "/examiner/settings", label: "Settings", icon: <Settings className="h-4 w-4" aria-hidden="true" /> },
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
  const [drawerOpen, setDrawerOpen] = useState(false);
  const navItems = role === "EXAMINER" ? EXAMINER_NAV : STUDENT_NAV;

  useEffect(() => {
    if (!drawerOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setDrawerOpen(false);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [drawerOpen]);

  async function handleLogout() {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
    } catch {
      // Navigate to login even if logout request fails
    }
    router.push("/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen flex bg-[#F7F8FA] text-[#17212B]">
      {/* Mobile Drawer Backdrop */}
      {drawerOpen && (
        <div
          aria-hidden="true"
          onClick={() => setDrawerOpen(false)}
          className="fixed inset-0 z-30 bg-black/50 md:hidden"
        />
      )}

      {/* Dark Charcoal Sidebar (#17232D) */}
      <aside
        aria-label="Workspace sidebar"
        className={`fixed inset-y-0 left-0 z-40 w-64 bg-[#17232D] text-[#E4E8ED] flex flex-col border-r border-[#22313D] transition-transform duration-200 md:static md:w-60 md:shrink-0 md:translate-x-0 ${
          drawerOpen ? "translate-x-0" : "-translate-x-full"
        }`}
      >
        <div className="px-5 py-5 border-b border-[#22313D] flex items-center justify-between gap-2.5">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[#1E293B] flex items-center justify-center text-white shrink-0">
              <ScanSearch className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="text-sm font-bold tracking-tight text-white">Error Detective</div>
              <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#8FA0B2]">
                {role === "EXAMINER" ? "Examiner Suite" : "Student Lab"}
              </div>
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDrawerOpen(false)}
            aria-label="Close sidebar"
            className="md:hidden rounded-lg p-1 text-[#B5C2CF] hover:bg-[#22313D] hover:text-white cursor-pointer"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <nav aria-label={role === "EXAMINER" ? "Examiner navigation" : "Student navigation"} className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {navItems.map((item) => {
            const active =
              item.href === "/examiner/exams"
                ? pathname === "/examiner/exams" ||
                  (pathname.startsWith("/examiner/exams/") && !pathname.startsWith("/examiner/exams/create"))
                : pathname === item.href || pathname.startsWith(item.href + "/");
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                onClick={() => setDrawerOpen(false)}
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
            type="button"
            onClick={handleLogout}
            className="w-full flex items-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-[#B5C2CF] hover:bg-[#22313D] hover:text-white transition-colors cursor-pointer"
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Sign out</span>
          </button>
        </div>
      </aside>

      {/* Main Content Area (#F7F8FA) */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-[#E4E8ED] px-4 sm:px-6 lg:px-8 py-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start sm:items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="Open navigation menu"
              aria-expanded={drawerOpen}
              className="md:hidden inline-flex items-center justify-center rounded-lg border border-[#E4E8ED] p-2 text-[#17212B] hover:bg-[#F7F8FA] shrink-0 cursor-pointer"
            >
              <Menu className="h-4 w-4" aria-hidden="true" />
            </button>
            <div className="min-w-0">
              <h1 className="text-lg sm:text-xl font-bold tracking-tight text-[#17212B] break-words">
                {title}
              </h1>
              {subtitle && (
                <p className="text-xs text-[#697586] mt-0.5 break-words">{subtitle}</p>
              )}
            </div>
          </div>
          {actions && <div className="flex flex-wrap items-center gap-2 sm:gap-3">{actions}</div>}
        </header>

        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1440px] w-full mx-auto min-w-0">
          {children}
        </main>
      </div>
    </div>
  );
}
