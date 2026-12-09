import { Database } from "lucide-react";

export function DbSetupBanner() {
  return (
    <div className="rounded-md border border-amber-200 bg-amber-50/70 px-4 py-3 text-sm text-amber-900">
      <div className="flex items-start gap-2.5">
        <Database className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
        <div className="space-y-1">
          <p className="font-medium">Database not connected</p>
          <p className="text-xs text-amber-800">
            Set <code className="font-mono">DATABASE_URL</code> in{" "}
            <code className="font-mono">.env</code>, then run{" "}
            <code className="font-mono">npm run db:migrate</code> and{" "}
            <code className="font-mono">npm run db:seed</code>.
          </p>
        </div>
      </div>
    </div>
  );
}
