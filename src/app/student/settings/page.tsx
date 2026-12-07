import { AppShell } from "@/components/ui/AppShell";

export default function StudentSettingsPage() {
  return (
    <AppShell
      role="STUDENT"
      title="Student Settings"
      subtitle="Default physics subject and preferred checking mode"
    >
      <div className="max-w-xl bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-3 text-sm text-[#697586]">
        <div className="font-semibold text-[#17212B]">Active Focus Topic</div>
        <p className="text-xs">
          Newtonian Mechanics (Newton&apos;s Laws, Free-Body Diagrams, Inclined Planes, Kinematics).
        </p>
      </div>
    </AppShell>
  );
}
