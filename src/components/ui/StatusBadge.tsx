"use client";

import React from "react";

type BadgeVariant = "neutral" | "accent" | "success" | "warning" | "error" | "dark";

const VARIANT_CLASSES: Record<BadgeVariant, string> = {
  neutral: "bg-[#F1F4F7] text-[#4A5568] border-[#E4E8ED]",
  accent: "bg-[#EEF2F6] text-[#1E293B] border-[#CBD5E1]",
  success: "bg-[#EAF6F0] text-[#21865B] border-[#BCE3D0]",
  warning: "bg-[#FDF5E7] text-[#B87718] border-[#F4DBAC]",
  error: "bg-[#FCECEC] text-[#D94B4B] border-[#F4C2C2]",
  dark: "bg-[#22313D] text-[#E4E8ED] border-[#324656]",
};

export function StatusBadge({
  children,
  variant = "neutral",
  className = "",
}: {
  children: React.ReactNode;
  variant?: BadgeVariant;
  className?: string;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs font-medium tracking-tight ${VARIANT_CLASSES[variant]} ${className}`}
    >
      {children}
    </span>
  );
}
