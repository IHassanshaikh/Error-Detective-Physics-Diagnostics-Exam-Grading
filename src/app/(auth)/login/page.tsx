"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PublicNavbar } from "@/components/ui/PublicNavbar";
import { readApiJson } from "@/lib/safeFetchJson";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function submitLogin(targetEmail: string, targetPassword: string) {
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail, password: targetPassword }),
      });
      const data = await readApiJson<{
        error?: string;
        user?: { role: "STUDENT" | "EXAMINER" };
      }>(res, "Login failed");
      if (!res.ok || !data.user) {
        setError(data.error || "Login failed");
        setLoading(false);
        return;
      }
      const home = data.user.role === "EXAMINER" ? "/examiner/dashboard" : "/student/dashboard";
      // Return to the page that required sign-in - same-origin paths for this role only (no open redirect).
      const next = new URLSearchParams(window.location.search).get("next") ?? "";
      const areaPrefix = data.user.role === "EXAMINER" ? "/examiner/" : "/student/";
      const safeNext = next.startsWith(areaPrefix) && !next.startsWith("//") && !next.includes("\\") ? next : "";
      router.push(safeNext || home);
      router.refresh();
    } catch {
      setError("Network error while signing in.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA]">
      <PublicNavbar />
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white rounded-xl border border-[#E4E8ED] p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-[#17212B]">Sign in to Error Detective</h1>
            <p className="text-xs text-[#697586] mt-1">
              Access your Student Lab or Examiner Assessment Suite
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-3.5 py-2.5 text-xs font-medium text-[#D94B4B]">
              {error}
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              submitLogin(email, password);
            }}
            className="space-y-4"
          >
            <div>
              <label htmlFor="login-email" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Email Address
              </label>
              <input
                id="login-email"
                name="email"
                type="email"
                autoComplete="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="you@institution.edu"
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label htmlFor="login-password" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Password
              </label>
              <input
                id="login-password"
                name="password"
                type="password"
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full rounded-lg bg-[#1E293B] hover:bg-[#0F172A] disabled:opacity-60 text-white py-2.5 text-sm font-semibold transition-colors cursor-pointer"
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </form>

          <div className="border-t border-[#E4E8ED] pt-4 space-y-2">
            <div className="text-[11px] font-mono-tech uppercase tracking-wider text-[#697586]">
              Demo Accounts
            </div>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                disabled={loading}
                onClick={() => submitLogin("student@errordetective.edu", "Student@123")}
                className="rounded-lg border border-[#E4E8ED] hover:border-[#1E293B] disabled:opacity-60 bg-[#F7F8FA] px-3 py-2 text-xs font-semibold text-[#17212B] cursor-pointer"
              >
                Demo Student
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={() => submitLogin("examiner@errordetective.edu", "Examiner@123")}
                className="rounded-lg bg-[#17232D] hover:bg-[#22313D] disabled:opacity-60 px-3 py-2 text-xs font-semibold text-white cursor-pointer"
              >
                Demo Examiner
              </button>
            </div>
          </div>

          <p className="text-xs text-center text-[#697586]">
            Need an account?{" "}
            <Link href="/register" className="text-[#1E293B] font-semibold hover:underline">
              Create one
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
