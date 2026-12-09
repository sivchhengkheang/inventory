"use client";

import { useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PageHeader, SurfaceSection } from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { collectFaultyAction } from "@/modules/service/service.actions";

interface DeployedOption {
  id: string;
  serialNumber: string;
  item: { sku: string; name: string };
  location: {
    name: string;
    school: { id: string; name: string } | null;
  };
  station: { stationCode: string } | null;
}

export function CollectFaultyForm({
  components,
  initialComponentId,
}: {
  components: DeployedOption[];
  initialComponentId?: string;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [componentUnitId, setComponentUnitId] = useState(
    initialComponentId &&
      components.some((c) => c.id === initialComponentId)
      ? initialComponentId
      : (components[0]?.id ?? "")
  );
  const [reportedIssue, setReportedIssue] = useState("");

  const selected = components.find((c) => c.id === componentUnitId);

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await collectFaultyAction({
        componentUnitId,
        reportedIssue,
      });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success(`Collected · Ticket ${res.data.ticketNo}`);
      router.push(`/service/${res.data.id}`);
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Broken Item"
        subtitle="Log a broken item back from a school"
        backHref="/service"
      />

      <div className="grid items-start gap-4 lg:grid-cols-5">
        <form
          onSubmit={handleSubmit}
          className="clay-surface space-y-4 rounded-2xl border border-white/80 p-5 lg:col-span-3"
        >
        <div className="space-y-1">
          <Label className="text-xs">Item at School</Label>
          <StyledSelect
            value={componentUnitId}
            onValueChange={setComponentUnitId}
            options={components.map((c) => ({
              value: c.id,
              label: `${c.serialNumber} · ${c.item.name} — ${
                c.location.school?.name ?? c.location.name
              }${c.station ? ` (${c.station.stationCode})` : ""}`,
            }))}
          />
        </div>

        <div className="space-y-1">
          <Label className="text-xs">What is Wrong?</Label>
          <Textarea
            required
            rows={4}
            value={reportedIssue}
            onChange={(e) => setReportedIssue(e.target.value)}
            placeholder="No power, screen broken, no boot..."
            className="text-sm"
          />
        </div>

        <div className="flex items-center justify-end gap-2 border-t pt-3">
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="h-9 text-xs"
            onClick={() => router.back()}
          >
            Cancel
          </Button>
          <Button
            type="submit"
            size="sm"
            className="h-9 text-xs"
            disabled={pending || !componentUnitId}
          >
            Send to Repair
          </Button>
        </div>
      </form>

      <SurfaceSection title="Item Info" className="lg:col-span-2">
        {selected ? (
          <div className="space-y-2.5 text-xs">
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Serial</span>
              <span className="font-mono font-medium">
                {selected.serialNumber}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Item</span>
              <span className="font-medium">{selected.item.name}</span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">School / Lab</span>
              <span>
                {selected.location.school?.name ?? selected.location.name}
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-muted-foreground">Station</span>
              <span className="font-mono">
                {selected.station?.stationCode ?? "—"}
              </span>
            </div>
            <div className="flex items-center justify-between border-t pt-2.5">
              <span className="text-muted-foreground">Next Destination</span>
              <StatusBadge value="INSPECTING" label="Inspection Bench" />
            </div>
          </div>
        ) : null}
      </SurfaceSection>
      </div>
    </div>
  );
}
