"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Menu, ScanSearch, X } from "lucide-react";

export function PublicNavbar() {
  const [menuOpen, setMenuOpen] = useState(false);

  return (
    <header className="bg-white border-b border-[#E4E8ED] sticky top-0 z-30">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="h-8 w-8 rounded-lg bg-[#1E293B] flex items-center justify-center text-white">
            <ScanSearch className="h-4 w-4" aria-hidden="true" />
          </div>
          <span className="font-bold text-base tracking-tight text-[#17212B]">
            Error Detective
          </span>
        </Link>

        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#697586]">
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

        <button
          type="button"
          onClick={() => setMenuOpen((o) => !o)}
          aria-expanded={menuOpen}
          aria-controls="public-mobile-nav"
          aria-label={menuOpen ? "Close navigation menu" : "Open navigation menu"}
          className="md:hidden inline-flex items-center justify-center rounded-lg border border-[#E4E8ED] p-2 text-[#17212B] hover:bg-[#F7F8FA] cursor-pointer"
        >
          {menuOpen ? <X className="h-5 w-5" aria-hidden="true" /> : <Menu className="h-5 w-5" aria-hidden="true" />}
        </button>
      </div>

      {menuOpen && (
        <nav
          id="public-mobile-nav"
          aria-label="Mobile navigation"
          className="md:hidden border-t border-[#E4E8ED] bg-white px-4 py-3 space-y-2 text-sm font-medium text-[#17212B]"
        >
          <Link
            href="/features"
            onClick={() => setMenuOpen(false)}
            className="block rounded-lg px-3 py-2 hover:bg-[#F7F8FA]"
          >
            Capabilities
          </Link>
          <Link
            href="/about"
            onClick={() => setMenuOpen(false)}
            className="block rounded-lg px-3 py-2 hover:bg-[#F7F8FA]"
          >
            Architecture
          </Link>
          <Link
            href="/login"
            onClick={() => setMenuOpen(false)}
            className="block rounded-lg px-3 py-2 hover:bg-[#F7F8FA]"
          >
            Sign in
          </Link>
          <Link
            href="/register"
            onClick={() => setMenuOpen(false)}
            className="block rounded-lg bg-[#1E293B] px-3 py-2 text-center font-semibold text-white"
          >
            Get started
          </Link>
        </nav>
      )}
    </header>
  );
}
