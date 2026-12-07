import { AppShell } from "@/components/ui/AppShell";

export default function ExaminerSettingsPage() {
  return (
    <AppShell
      role="EXAMINER"
      title="Examiner Settings"
      subtitle="Default checking mode, mathematical tolerance, and local storage configuration"
    >
      <div className="max-w-2xl bg-white rounded-xl border border-[#E4E8ED] p-6 space-y-4 text-sm text-[#697586]">
        <div>
          <div className="font-semibold text-[#17212B]">Database &amp; Storage</div>
          <p className="mt-1 text-xs">
            All examination records, rubrics, and audit logs are persisted locally in SQLite
            (<code className="font-mono-tech">data/error-detective.db</code>). Uploaded answer sheets
            are stored outside the public web root under{" "}
            <code className="font-mono-tech">storage/answer-sheets</code>.
          </p>
        </div>
        <div>
          <div className="font-semibold text-[#17212B]">Mathematical Verification</div>
          <p className="mt-1 text-xs">
            Independent algebraic and unit checks run via Python SymPy &amp; Pint.
          </p>
        </div>
      </div>
    </AppShell>
  );
}
