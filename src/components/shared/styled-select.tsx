"use client";

import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
}

interface StyledSelectProps {
  value: string;
  onValueChange: (value: string) => void;
  options: SelectOption[];
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  name?: string;
  compact?: boolean;
}

export function StyledSelect({
  value,
  onValueChange,
  options,
  placeholder = "Select...",
  disabled,
  className,
  name,
  compact = false,
}: StyledSelectProps) {
  const selected = options.find((opt) => opt.value === value);

  return (
    <>
      {name ? <input type="hidden" name={name} value={value} /> : null}
      <Select
        value={value}
        onValueChange={(next) => onValueChange(next ?? "")}
        disabled={disabled}
      >
        <SelectTrigger
          size={compact ? "sm" : "default"}
          className={cn(
            compact
              ? "!h-7 w-auto gap-1 rounded-lg border border-slate-200/80 bg-slate-50/90 !py-0 !pr-1.5 !pl-2 !text-[11px] font-medium text-slate-700 shadow-none [&_svg]:size-3"
              : "clay-inset h-10 w-full rounded-[10px] border-white/75 text-[13px] md:h-9 md:rounded-xl md:text-xs",
            className
          )}
        >
          <SelectValue placeholder={placeholder}>
            <span
              className={cn(
                "truncate",
                selected
                  ? "font-medium text-slate-900"
                  : "font-normal text-[#64748b]"
              )}
            >
              {selected?.label ?? placeholder}
            </span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="start" className="max-h-72">
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value} className="text-sm md:text-xs">
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
