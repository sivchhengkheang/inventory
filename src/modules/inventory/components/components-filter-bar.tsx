"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { StyledSelect } from "@/components/shared/styled-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ITEM_CATEGORY_META } from "@/lib/categories";

const STATUS_OPTIONS = [
  { value: "ALL", label: "All Statuses" },
  { value: "IN_STOCK", label: "In Stock" },
  { value: "DEPLOYED", label: "At School" },
  { value: "INSPECTING", label: "Inspecting" },
  { value: "IN_REPAIR", label: "In Repair" },
  { value: "QC_TESTING", label: "QC Testing" },
  { value: "REFURBISHED", label: "Refurbished" },
  { value: "SCRAPPED_RMA", label: "Retired / Scrap" },
];

const CATEGORY_OPTIONS = [
  { value: "ALL", label: "All Categories" },
  ...ITEM_CATEGORY_META,
];

export function ComponentsFilterBar({
  initialQ,
  initialStatus,
  initialCategory = "ALL",
}: {
  initialQ: string;
  initialStatus: string;
  initialCategory?: string;
}) {
  const router = useRouter();
  const [q, setQ] = useState(initialQ);
  const [status, setStatus] = useState(initialStatus);
  const [category, setCategory] = useState(initialCategory);

  function apply(nextQ: string, nextStatus: string, nextCategory: string) {
    const params = new URLSearchParams();
    if (nextQ.trim()) params.set("q", nextQ.trim());
    if (nextStatus && nextStatus !== "ALL") params.set("status", nextStatus);
    if (nextCategory && nextCategory !== "ALL") {
      params.set("category", nextCategory);
    }
    const qs = params.toString();
    router.push(qs ? `/components?${qs}` : "/components");
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    apply(q, status, category);
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-wrap items-center gap-2">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search serial, asset tag, SKU..."
        className="h-8 w-64 bg-white font-mono text-xs"
      />
      <div className="w-40">
        <StyledSelect
          value={category}
          onValueChange={(next) => {
            setCategory(next);
            apply(q, status, next);
          }}
          options={CATEGORY_OPTIONS}
          className="h-8"
        />
      </div>
      <div className="w-40">
        <StyledSelect
          value={status}
          onValueChange={(next) => {
            setStatus(next);
            apply(q, next, category);
          }}
          options={STATUS_OPTIONS}
          className="h-8"
        />
      </div>
      <Button type="submit" variant="outline" size="sm" className="h-8 text-xs">
        Filter
      </Button>
    </form>
  );
}
