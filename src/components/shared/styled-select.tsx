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
}

export function StyledSelect({
  value,
  onValueChange,
  options,
  placeholder = "Select...",
  disabled,
  className,
  name,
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
          className={cn(
            "clay-inset h-9 w-full rounded-xl border-white/75 text-xs",
            className
          )}
        >
          <SelectValue placeholder={placeholder}>
            <span className="truncate">{selected?.label ?? placeholder}</span>
          </SelectValue>
        </SelectTrigger>
        <SelectContent align="start" className="max-h-72">
          {options.map((opt) => (
            <SelectItem key={opt.value} value={opt.value} className="text-xs">
              {opt.label}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
    </>
  );
}
