"use client";

import {
  Pagination,
  PaginationContent,
  PaginationEllipsis,
  PaginationItem,
  PaginationLink,
  PaginationNext,
  PaginationPrevious,
} from "@/components/ui/pagination";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export const DEFAULT_PAGE_SIZE = 10;
export const DEFAULT_PAGE_SIZE_OPTIONS = [10, 25, 50, 100, 0] as const;

type PageToken = number | "ellipsis-left" | "ellipsis-right";

/** Build compact page tokens (`1 ... p-1 p p+1 ... N`) for large page sets. */
function buildPageTokens(current: number, totalPages: number): PageToken[] {
  if (totalPages <= 7) {
    return Array.from({ length: totalPages }, (_, i) => i + 1);
  }

  const tokens: PageToken[] = [1];
  const left = Math.max(2, current - 1);
  const right = Math.min(totalPages - 1, current + 1);

  if (left > 2) tokens.push("ellipsis-left");
  for (let p = left; p <= right; p += 1) {
    tokens.push(p);
  }
  if (right < totalPages - 1) tokens.push("ellipsis-right");

  tokens.push(totalPages);
  return tokens;
}

interface TablePaginationProps {
  start: number;
  end: number;
  total: number;
  unitLabel: string;
  page: number;
  totalPages: number;
  pageSize: number;
  pageSizeOptions?: readonly number[];
  onPageSizeChange: (nextSize: number) => void;
  onPageChange: (nextPage: number) => void;
}

/** Shared table footer built with shadcn Select and Pagination primitives. */
export function TablePagination({
  start,
  end,
  total,
  unitLabel,
  page,
  totalPages,
  pageSize,
  pageSizeOptions = DEFAULT_PAGE_SIZE_OPTIONS,
  onPageSizeChange,
  onPageChange,
}: TablePaginationProps) {
  const pageTokens = buildPageTokens(page, totalPages);

  return (
    <div className="flex flex-col gap-2.5 border-t border-slate-200/75 bg-slate-50/40 px-3 py-2.5 text-xs text-slate-500 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:px-4 xl:px-5">
      <span className="tabular-nums">
        Showing{" "}
        <strong className="font-semibold text-slate-800">
          {start}–{end}
        </strong>{" "}
        of <strong className="font-semibold text-slate-800">{total}</strong>{" "}
        {unitLabel}
      </span>

      <div className="flex w-full flex-wrap items-center justify-between gap-2 sm:w-auto sm:justify-end sm:gap-3">
        <div className="flex items-center gap-2">
          <span className="whitespace-nowrap text-slate-500">Rows</span>
          <Select
            value={String(pageSize)}
            onValueChange={(next) => {
              if (next !== null) onPageSizeChange(Number(next));
            }}
          >
            <SelectTrigger
              aria-label="Rows per page"
              size="sm"
              className="!h-10 w-[76px] rounded-lg border-slate-200/85 bg-white px-2.5 text-sm font-medium text-slate-700 shadow-none sm:!h-7.5 sm:w-[72px] sm:text-xs"
            >
              <SelectValue>
                {pageSize === 0 ? "All" : String(pageSize)}
              </SelectValue>
            </SelectTrigger>
            <SelectContent align="end" className="min-w-[84px]">
              {pageSizeOptions.map((size) => (
                <SelectItem
                  key={size}
                  value={String(size)}
                  className="text-xs tabular-nums"
                >
                  {size === 0 ? "All" : size}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>

        {totalPages > 1 ? (
          <Pagination className="mx-0 w-auto justify-end">
            <PaginationContent>
              <PaginationItem>
                <PaginationPrevious
                  disabled={page <= 1}
                  onClick={() => onPageChange(Math.max(1, page - 1))}
                />
              </PaginationItem>

              {pageTokens.map((token) => (
                <PaginationItem key={token}>
                  {token === "ellipsis-left" || token === "ellipsis-right" ? (
                    <PaginationEllipsis />
                  ) : (
                    <PaginationLink
                      isActive={token === page}
                      onClick={() => onPageChange(token)}
                    >
                      {token}
                    </PaginationLink>
                  )}
                </PaginationItem>
              ))}

              <PaginationItem>
                <PaginationNext
                  disabled={page >= totalPages}
                  onClick={() => onPageChange(Math.min(totalPages, page + 1))}
                />
              </PaginationItem>
            </PaginationContent>
          </Pagination>
        ) : null}
      </div>
    </div>
  );
}
