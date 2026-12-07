"use client";

import React from "react";
import Link from "next/link";
import { ScanSearch } from "lucide-react";

export function PublicNavbar() {
  return (
    <header className="bg-white border-b border-[#E4E8ED] sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-6 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-[#1E293B] flex items-center justify-center text-white">
            <ScanSearch className="h-4 w-4" />
          </div>
          <span className="font-bold text-base tracking-tight text-[#17212B]">
            Error Detective
          </span>
        </Link>

        <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-[#697586]">
          <Link href="/features" className="hover:text-[#17212B] transition-colors">
            Capabilities
          </Link>
          <Link href="/about" className="hover:text-[#17212B] transition-colors">
            Architecture
          </Link>
          <Link href="/login" className="hover:text-[#17212B] transition-colors">
            Sign in
          </Link>
          <Link
            href="/register"
            className="px-4 py-2 rounded-lg bg-[#1E293B] hover:bg-[#0F172A] text-white font-semibold transition-colors"
          >
            Get started
          </Link>
        </nav>
      </div>
    </header>
  );
}
