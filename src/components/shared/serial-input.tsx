"use client";

import { useState, type KeyboardEvent } from "react";
import { X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

interface SerialInputProps {
  value: string[];
  onChange: (serials: string[]) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
}

export function SerialInput({
  value,
  onChange,
  placeholder = "Scan or type serial number, press Enter...",
  disabled,
  className,
}: SerialInputProps) {
  const [draft, setDraft] = useState("");

  function appendTokens(raw: string) {
    const tokens = raw
      .split(/[\s,;]+/)
      .map((s) => s.trim())
      .filter(Boolean);
    if (tokens.length === 0) return;

    const next = [...value];
    for (const token of tokens) {
      if (!next.includes(token)) {
        next.push(token);
      }
    }
    onChange(next);
    setDraft("");
  }

  function handleKeyDown(e: KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      e.stopPropagation();
      appendTokens(draft);
    } else if (e.key === "Backspace" && draft === "" && value.length > 0) {
      onChange(value.slice(0, -1));
    }
  }

  return (
    <div className={cn("space-y-2", className)}>
      <div className="flex items-center gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            if (draft.trim()) appendTokens(draft);
          }}
          placeholder={placeholder}
          disabled={disabled}
          className="h-9 font-mono text-xs"
        />
        <button
          type="button"
          disabled={disabled || !draft.trim()}
          onClick={() => appendTokens(draft)}
          className="h-9 shrink-0 rounded-md border bg-white px-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-40"
        >
          Add
        </button>
        <span className="shrink-0 rounded border bg-muted/50 px-2 py-1 font-mono text-xs tabular-nums text-muted-foreground">
          {value.length}
        </span>
      </div>

      {value.length > 0 ? (
        <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto rounded-md border bg-muted/20 p-2">
          {value.map((serial) => (
            <span
              key={serial}
              className="inline-flex items-center gap-1 rounded border bg-white px-2 py-0.5 font-mono text-xs text-foreground"
            >
              {serial}
              <button
                type="button"
                onClick={() => onChange(value.filter((s) => s !== serial))}
                className="text-muted-foreground hover:text-foreground"
                aria-label={`Remove ${serial}`}
              >
                <X className="h-3 w-3" />
              </button>
            </span>
          ))}
        </div>
      ) : null}
    </div>
  );
}
