"use client";

import React, { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { PublicNavbar } from "@/components/ui/PublicNavbar";
import { readApiJson } from "@/lib/safeFetchJson";

export default function RegisterPage() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<"STUDENT" | "EXAMINER">("STUDENT");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (loading) return;
    setError("");
    setLoading(true);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: name.trim(), email: email.trim(), password, role }),
      });
      const data = await readApiJson<{ error?: string }>(res, "Registration failed");
      if (!res.ok) {
        setError(data.error || "Registration failed");
        setLoading(false);
        return;
      }
      router.push(role === "EXAMINER" ? "/examiner/dashboard" : "/student/dashboard");
      router.refresh();
    } catch {
      setError("Network error during registration.");
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA]">
      <PublicNavbar />
      <div className="flex-1 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-md bg-white rounded-xl border border-[#E4E8ED] p-6 sm:p-8 space-y-6">
          <div>
            <h1 className="text-2xl font-bold text-[#17212B]">Create Account</h1>
            <p className="text-xs text-[#697586] mt-1">
              Choose your role to initialize your workspace profile
            </p>
          </div>

          {error && (
            <div role="alert" className="rounded-lg border border-[#F4C2C2] bg-[#FCECEC] px-3.5 py-2.5 text-xs font-medium text-[#D94B4B]">
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div role="group" aria-label="Account role" className="grid grid-cols-2 gap-2">
              {(["STUDENT", "EXAMINER"] as const).map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-pressed={role === r}
                  onClick={() => setRole(r)}
                  className={`py-2 rounded-lg text-xs font-semibold border cursor-pointer transition-colors ${
                    role === r
                      ? "bg-[#17232D] text-white border-[#17232D]"
                      : "bg-[#F7F8FA] text-[#697586] border-[#E4E8ED]"
                  }`}
                >
                  {r === "STUDENT" ? "Student" : "Examiner"}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="register-name" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Full Name
              </label>
              <input
                id="register-name"
                name="name"
                type="text"
                required
                minLength={2}
                maxLength={100}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Dr. Elena Vance"
                className="w-full rounded-lg border border-[#E4E8ED] px-3.5 py-2.5 text-sm focus:outline-none focus:border-[#1E293B]"
              />
            </div>

            <div>
              <label htmlFor="register-email" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Email Address
              </label>
              <input
                id="register-email"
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
              <label htmlFor="register-password" className="block text-xs font-semibold text-[#17212B] mb-1.5">
                Password (min 8 chars)
              </label>
              <input
                id="register-password"
                name="password"
                type="password"
                autoComplete="new-password"
                required
                minLength={8}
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
              {loading ? "Creating account..." : "Create Account"}
            </button>
          </form>

          <p className="text-xs text-center text-[#697586]">
            Already registered?{" "}
            <Link href="/login" className="text-[#1E293B] font-semibold hover:underline">
              Sign in
            </Link>
          </p>
        </div>
      </div>
    </div>
  );
}
