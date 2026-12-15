"use client";

import { useEffect, useRef, useState } from "react";
import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { parseSpecLines, serializeSpecLines } from "@/lib/spec-lines";

interface SpecificationsEditorProps {
  value: string;
  onChange: (next: string) => void;
  label?: string;
  hint?: string;
}

function getRowPlaceholder(idx: number): string {
  if (idx === 0) {
    return "e.g. CPU: Intel N150 / 24 inch FHD LED / USB wireless";
  }
  return "Additional specification...";
}

function hydrateRows(value: string): string[] {
  const parsed = parseSpecLines(value);
  return parsed.length > 0 ? parsed : [""];
}

export function SpecificationsEditor({
  value,
  onChange,
  label = "Specifications",
  hint,
}: SpecificationsEditorProps) {
  const [rows, setRows] = useState<string[]>(() => hydrateRows(value));
  const lastEmittedRef = useRef<string>(value);
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const pendingFocusIdxRef = useRef<number | null>(null);

  useEffect(() => {
    if (value !== lastEmittedRef.current) {
      lastEmittedRef.current = value;
      setRows(hydrateRows(value));
    }
  }, [value]);

  useEffect(() => {
    const focusIdx = pendingFocusIdxRef.current;
    if (focusIdx !== null) {
      pendingFocusIdxRef.current = null;
      inputRefs.current[focusIdx]?.focus();
    }
  }, [rows]);

  function commitRows(nextRows: string[]) {
    const normalizedRows = nextRows.length > 0 ? nextRows : [""];
    setRows(normalizedRows);
    const serialized = serializeSpecLines(normalizedRows);
    if (serialized !== value) {
      lastEmittedRef.current = serialized;
      onChange(serialized);
    }
  }

  function handleAddRow(afterIdx?: number) {
    const insertAt = afterIdx !== undefined ? afterIdx + 1 : rows.length;
    const nextRows = [
      ...rows.slice(0, insertAt),
      "",
      ...rows.slice(insertAt),
    ];
    pendingFocusIdxRef.current = insertAt;
    commitRows(nextRows);
  }

  function handleRemoveRow(idx: number) {
    if (rows.length <= 1) {
      commitRows([""]);
      return;
    }
    const nextRows = rows.filter((_, i) => i !== idx);
    commitRows(nextRows);
  }

  function handlePaste(idx: number, pasted: string) {
    const split = parseSpecLines(pasted);
    if (split.length <= 1) return false;

    const current = rows[idx]?.trim() ?? "";
    const replacement = current ? [current, ...split] : split;
    const nextRows = [
      ...rows.slice(0, idx),
      ...replacement,
      ...rows.slice(idx + 1),
    ];
    commitRows(nextRows);
    return true;
  }

  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label className="text-xs font-medium">{label}</Label>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => handleAddRow()}
          className="h-6 gap-1 px-2 text-[11px] font-medium text-slate-600 hover:text-slate-900"
        >
          <Plus className="h-3 w-3" />
          Add Spec
        </Button>
      </div>

      <div className="space-y-1.5 rounded-lg border border-border/70 bg-slate-50/50 p-2">
        {rows.map((rowValue, idx) => (
          <div key={idx} className="flex items-center gap-1.5">
            <span className="w-3 shrink-0 text-center font-mono text-xs text-slate-400">
              -
            </span>
            <Input
              ref={(el) => {
                inputRefs.current[idx] = el;
              }}
              value={rowValue}
              onChange={(e) => {
                const nextRows = [...rows];
                nextRows[idx] = e.target.value;
                commitRows(nextRows);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  handleAddRow(idx);
                }
              }}
              onPaste={(e) => {
                const text = e.clipboardData.getData("text");
                if (text && handlePaste(idx, text)) {
                  e.preventDefault();
                }
              }}
              placeholder={getRowPlaceholder(idx)}
              className="h-8 bg-white text-xs"
            />
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => handleRemoveRow(idx)}
              disabled={rows.length === 1 && !rowValue.trim()}
              aria-label={`Remove specification ${idx + 1}`}
              className="h-8 w-8 shrink-0 p-0 text-slate-400 hover:text-slate-700 disabled:opacity-30"
            >
              <X className="h-3.5 w-3.5" />
            </Button>
          </div>
        ))}
      </div>

      <p className="text-[11px] text-muted-foreground">
        {hint ??
          "One specification per line — shown as bullets on Delivery Notes (Press Enter or paste multiple lines)."}
      </p>
    </div>
  );
}
