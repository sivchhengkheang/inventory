"use client";

import { useState, useTransition, type FormEvent } from "react";
import { Plus } from "lucide-react";
import { toast } from "sonner";
import {
  CodePill,
  PageHeader,
  TableSection,
} from "@/components/shared/page-palette";
import { StatusBadge } from "@/components/shared/status-badge";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { createLocationAction } from "@/modules/settings/settings.actions";

interface LocationRow {
  id: string;
  code: string;
  name: string;
  type: string;
  isSystem: boolean;
  school?: { name: string } | null;
}

const LOCATION_TYPE_OPTIONS = [
  { value: "HQ_STOCK", label: "HQ Stock" },
  { value: "STAGING", label: "Staging" },
  { value: "REPAIR_BENCH", label: "Repair Bench" },
  { value: "REFURBISHED", label: "Refurbished" },
  { value: "SCRAP", label: "Broken / Scrap" },
];

export function LocationsView({ locations }: { locations: LocationRow[] }) {
  const [pending, startTransition] = useTransition();
  const [open, setOpen] = useState(false);
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [type, setType] = useState("HQ_STOCK");

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await createLocationAction({ code, name, type });
      if (!res.ok) {
        toast.error(res.error);
        return;
      }
      toast.success("Location added");
      setCode("");
      setName("");
      setOpen(false);
    });
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="Locations"
        subtitle="Stockrooms, repair desks, and school labs"
      />

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="text-sm">New Location</DialogTitle>
          </DialogHeader>
          <form onSubmit={handleSubmit} className="space-y-3">
            <div className="space-y-1">
              <Label className="text-xs">Code</Label>
              <Input
                required
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="HQ-SHELF-A"
                className="h-9 font-mono text-xs uppercase"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Name</Label>
              <Input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="HQ Shelf A"
                className="h-9 text-sm"
              />
            </div>
            <div className="space-y-1">
              <Label className="text-xs">Type</Label>
              <StyledSelect
                value={type}
                onValueChange={setType}
                options={LOCATION_TYPE_OPTIONS}
              />
            </div>
            <Button
              type="submit"
              size="sm"
              className="h-9 w-full text-xs"
              disabled={pending}
            >
              Save Location
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      <TableSection
        commandBar={
          <>
            <Button
              type="button"
              size="sm"
              className="h-9 px-4 text-[13px]"
              onClick={() => setOpen(true)}
            >
              <Plus className="h-4 w-4" />
              New Location
            </Button>
            <span className="text-[13px] text-slate-500">
              <strong className="font-mono font-medium text-slate-700">
                {locations.length}
              </strong>{" "}
              locations
            </span>
          </>
        }
      >
        <Table>
          <TableHeader>
            <TableRow className="h-9 text-xs">
              <TableHead className="w-12 text-center">No.</TableHead>
              <TableHead>Code</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Type</TableHead>
              <TableHead>School</TableHead>
              <TableHead>Scope</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {locations.map((loc, idx) => (
              <TableRow key={loc.id} className="h-10 text-xs">
                <TableCell className="text-center font-mono text-slate-400 tabular-nums">
                  {idx + 1}
                </TableCell>
                <TableCell>
                  <CodePill>{loc.code}</CodePill>
                </TableCell>
                <TableCell className="font-medium">{loc.name}</TableCell>
                <TableCell>
                  <StatusBadge value={loc.type} />
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {loc.school?.name ?? "—"}
                </TableCell>
                <TableCell className="text-muted-foreground">
                  {loc.isSystem ? "System" : "Custom"}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </TableSection>
    </div>
  );
}
