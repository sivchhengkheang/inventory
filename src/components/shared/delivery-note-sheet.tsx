"use client";
import { useEffect, useRef, useState } from "react";
import Image from "next/image";
import { cn } from "@/lib/utils";
import { getAllocationTypeMeta } from "@/modules/deployments/allocation-types";
import {
  buildDeliveryNoteFilename,
  type DeliveryNoteData,
  type DeliveryNoteItemRow,
} from "@/modules/deployments/delivery-note-items";
import koompiLogo from "../../../public/koompi-logo-charcoal.png";

export type { DeliveryNoteData, DeliveryNoteItemRow };

const PRINT_ROOT_ID = "koompi-print-root";
const PRINT_PAGE_STYLE_ID = "koompi-print-page-style";

type PrintLayoutPreference = "auto" | "landscape" | "portrait";
type ResolvedPrintLayout = "landscape" | "portrait";

export function triggerDeliveryNotePrint(inModal = false) {
  if (typeof window === "undefined") return;

  const existingRoot = document.getElementById(PRINT_ROOT_ID);
  if (existingRoot) existingRoot.remove();
  document.getElementById(PRINT_PAGE_STYLE_ID)?.remove();

  const modalPrintable = document.querySelector<HTMLElement>(
    '[data-slot="dialog-content"] .delivery-note-printable',
  );
  const sourcePrintable =
    (inModal ? modalPrintable : null) ??
    modalPrintable ??
    document.querySelector<HTMLElement>(".delivery-note-printable");

  const isPortrait =
    sourcePrintable?.dataset.printOrientation === "portrait";
  const printFilename = sourcePrintable?.dataset.printFilename;
  const previousTitle = document.title;
  if (printFilename) {
    document.title = printFilename.replace(/\.pdf$/i, "");
  }

  if (sourcePrintable) {
    const printRoot = document.createElement("div");
    printRoot.id = PRINT_ROOT_ID;
    printRoot.appendChild(sourcePrintable.cloneNode(true));
    document.body.appendChild(printRoot);
  }

  if (isPortrait) {
    const styleEl = document.createElement("style");
    styleEl.id = PRINT_PAGE_STYLE_ID;
    styleEl.textContent =
      "@media print { @page { size: A4 portrait; margin: 0; } }";
    document.head.appendChild(styleEl);
    document.body.classList.add("print-delivery-portrait");
  } else {
    document.body.classList.remove("print-delivery-portrait");
  }

  document.body.classList.add("print-delivery-note");
  if (inModal) {
    document.body.classList.add("print-delivery-note-modal");
  }

  let cleanedUp = false;
  const mediaQuery =
    typeof window.matchMedia === "function"
      ? window.matchMedia("print")
      : null;

  const cleanup = () => {
    if (cleanedUp) return;
    cleanedUp = true;
    window.clearTimeout(fallbackTimer);
    document.title = previousTitle;
    document.body.classList.remove("print-delivery-note");
    document.body.classList.remove("print-delivery-note-modal");
    document.body.classList.remove("print-delivery-portrait");
    document.getElementById(PRINT_ROOT_ID)?.remove();
    document.getElementById(PRINT_PAGE_STYLE_ID)?.remove();
    window.removeEventListener("afterprint", cleanup);
    mediaQuery?.removeEventListener?.("change", handleMediaChange);
  };

  const handleMediaChange = (event: MediaQueryListEvent) => {
    if (!event.matches) cleanup();
  };

  window.addEventListener("afterprint", cleanup);
  mediaQuery?.addEventListener?.("change", handleMediaChange);
  // Fallback for browsers (e.g. mobile Safari) where afterprint may be skipped
  const fallbackTimer = window.setTimeout(cleanup, 60_000);
  window.print();
}

type SheetVariant = "delivery" | "cancellation";

function DocumentCopy({
  data,
  variant,
  layout = "landscape",
  measureOnly = false,
}: {
  data: DeliveryNoteData;
  variant: SheetVariant;
  layout?: ResolvedPrintLayout;
  measureOnly?: boolean;
}) {
  const isCancellation = variant === "cancellation";
  const cleanAddress =
    data.address && !/^https?:\/\//i.test(data.address.trim())
      ? data.address.trim()
      : "";
  const locationValue = (data.province || cleanAddress || "").trim();
  const contactPerson = data.contactPerson?.trim() || "";
  const phoneNumber = data.phoneNumber?.trim() || "";
  const toName = data.toName?.trim() || "";
  const typeMeta = getAllocationTypeMeta(data.allocationType);
  const displayDate = isCancellation ? data.cancelledAt || data.date : data.date;

  return (
    <div
      className={cn(
        "relative flex flex-col justify-between border-none bg-white text-[11px] leading-snug text-slate-900 shadow-none",
        !measureOnly &&
          (layout === "portrait"
            ? "min-h-[268mm] print:min-h-[272mm]"
            : "min-h-[168mm] print:min-h-[174mm]"),
      )}
    >
      <div>
        {/* Top brand + title bar */}
        <div className="flex items-start justify-between gap-4 pb-6">
          <div className="flex items-center gap-2">
            <Image src={koompiLogo} alt="logo" className="w-[120px]" />
          </div>
          <div className="text-right">
            <h3
              className={
                isCancellation
                  ? "text-[18px] font-extrabold tracking-tight text-rose-700"
                  : "text-[19px] font-extrabold tracking-tight text-slate-700"
              }
            >
              {isCancellation ? "CANCELLATION NOTE" : "DELIVERY NOTE"}
            </h3>
            {isCancellation ? (
              <p className="mt-0.5 font-mono text-[10px] font-semibold text-slate-500">
                {data.deploymentNo}
              </p>
            ) : null}
          </div>
        </div>

        {/* From + Date */}
        <div className="grid grid-cols-1 gap-3 pb-5 sm:grid-cols-[1.55fr_0.95fr] sm:gap-4 print:grid-cols-[1.55fr_0.95fr] print:gap-4">
          <div className="min-w-0 space-y-1">
            <div className="grid grid-cols-[92px_1fr] gap-2">
              <span className="font-semibold text-slate-900">From:</span>
              <span className="sm:whitespace-nowrap print:whitespace-nowrap">KOOMPI Co., Ltd.</span>
            </div>
            <div className="grid grid-cols-[92px_1fr] gap-2">
              <span className="font-semibold text-slate-900">
                Phone Number:
              </span>
              <span className="sm:whitespace-nowrap print:whitespace-nowrap">069551651 / 077990887</span>
            </div>
            <div className="grid grid-cols-[92px_1fr] gap-2">
              <span className="font-semibold text-slate-900">Address:</span>
              <span className="text-[10.5px] leading-tight text-slate-700">
                #92E1, Rooftop &amp; Floor 2 Room A&amp;B, St 19, Chey Chumnes,
                Khan Daun Penh, Phnom Penh, Cambodia
              </span>
            </div>
          </div>

          <div className="min-w-0 space-y-1">
            <div className="grid grid-cols-[44px_1fr] gap-1.5">
              <span className="font-semibold text-slate-900">Date:</span>
              <span className="border-b border-slate-300 pb-0.3 font-mono text-[10.5px] text-slate-900 sm:whitespace-nowrap print:whitespace-nowrap">
                {displayDate}
              </span>
            </div>
          </div>
        </div>

        {/* Recipient / To Block */}
        <div className="mb-4 max-w-[330px] space-y-1.5 pb-5">
          {toName ? (
            <div className="grid grid-cols-[96px_1fr] items-end gap-2">
              <span className="text-slate-800">To:</span>
              <span className="border-b border-slate-200 pb-0.3 font-semibold text-slate-900">
                {toName}
              </span>
            </div>
          ) : null}
          {contactPerson ? (
            <div className="grid grid-cols-[96px_1fr] items-end gap-2">
              <span className="text-slate-800">Contact Person:</span>
              <span className="border-b border-slate-200 pb-0.3 font-semibold text-slate-900">
                {contactPerson}
              </span>
            </div>
          ) : null}
          {phoneNumber ? (
            <div className="grid grid-cols-[96px_1fr] items-end gap-2">
              <span className="text-slate-800">Phone Number:</span>
              <span className="border-b border-slate-200 pb-0.3 font-semibold tabular-nums text-slate-900">
                {phoneNumber}
              </span>
            </div>
          ) : null}
          {locationValue ? (
            <div className="grid grid-cols-[96px_1fr] items-end gap-2">
              <span className="text-slate-800">Province:</span>
              <span className="border-b border-slate-200 pb-0.3 font-semibold text-slate-900">
                {locationValue}
              </span>
            </div>
          ) : null}
        </div>

        {/* Items Table (Dark navy/slate header matching PDF) */}
        <div className="w-full overflow-x-auto print:overflow-visible">
        <table className="delivery-note-table w-full border-collapse border border-slate-500 pb-5 text-[10.5px]">
          <thead>
            <tr className="bg-[#1e293b] text-white">
              <th className="w-9 border border-slate-500 px-2 py-2 text-center font-bold">
                NO
              </th>
              <th className="border border-slate-500 px-2.5 py-2 text-center font-bold">
                ITEMS
              </th>
              <th className="w-9 border border-slate-500 px-2 py-2 text-center font-bold">
                QTY
              </th>
              <th className="w-[15%] border border-slate-500 px-2.5 py-2 text-center font-bold">
                REMARK
              </th>
            </tr>
          </thead>
          <tbody>
            {isCancellation ? (
              <tr>
                <td className="border border-slate-400 px-2 py-2.5 text-center font-semibold">
                  1
                </td>
                <td className="border border-slate-500 px-2.5 py-2.5 text-slate-900">
                  <div className="font-bold text-rose-700">
                    Deployment Cancelled — {data.deploymentNo}
                  </div>
                  <div className="mt-1 text-[9.5px] text-slate-700">
                    This deployment has been cancelled and all items (
                    {data.originalItemCount ?? 0} unit(s)) have been returned to
                    KOOMPI stock.
                  </div>
                  {data.cancelReason ? (
                    <div className="mt-1 text-[9.5px] text-slate-800">
                      <strong>Reason:</strong> {data.cancelReason}
                    </div>
                  ) : null}
                </td>
                <td className="border border-slate-400 px-2 py-2.5 text-center font-bold tabular-nums">
                  0
                </td>
                <td className="border border-slate-400 px-2.5 py-2.5 text-center text-[10px] font-semibold text-rose-700">
                  Cancelled
                </td>
              </tr>
            ) : (
              data.items.map((row, idx) => (
                <tr key={`${row.name}-${idx}`} className="align-t">
                  <td className="border border-slate-400 px-2 py-2 text-center font-semibold">
                    {idx + 1}
                  </td>
                  <td className="border border-slate-500 px-2.5 py-2 font-semibold text-slate-900">
                    {row.name}

                    {row.remarkLines.length > 0 ? (
                      <div className="mt-1 space-y-0.5 text-[8px] leading-tight font-light text-slate-900">
                        {row.remarkLines.map((line, lIdx) => (
                          <div
                            key={lIdx}
                            className={
                              line === "" ? "h-1.5" : "whitespace-pre-wrap"
                            }
                          >
                            {line}
                          </div>
                        ))}
                      </div>
                    ) : (
                      " "
                    )}
                  </td>
                  <td className="border border-slate-400 px-2 py-2 text-center font-bold tabular-nums items-center justify-center">
                    {row.qty}
                  </td>
                  <td className="border border-slate-400 px-2.5 py-2 text-[10px] leading-relaxed text-slate-800"></td>
                </tr>
              ))
            )}
            {data.note ? (
              <tr>
                <td
                  colSpan={4}
                  className="border border-slate-400 bg-slate-50/70 px-2.5 py-1.5 text-[10px] text-slate-700"
                >
                  <strong>Note:</strong> {data.note}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
        </div>
      </div>

      {/* Seen and Acknowledged signature footer */}
      <div className="delivery-note-signature grid w-full grid-cols-2 items-end gap-4 pt-8 text-center text-[10.5px] sm:gap-10 print:gap-10">
        <div className="min-w-0">
          <p className="text-[9px] text-slate-500">Acknowledged By</p>
          <p className="font-bold text-slate-900">KOOMPI Representative</p>
          <div className="mx-auto mt-14 w-full max-w-40 border-b border-slate-300 print:w-40" />
        </div>
        <div className="min-w-0">
          <p className="text-[9px] text-slate-500">Acknowledged By</p>
          <p className="font-bold text-slate-900">
            {typeMeta.representativeTitle}
          </p>
          <div className="mx-auto mt-14 w-full max-w-44 border-b border-slate-300 print:w-44" />
        </div>
      </div>
    </div>
  );
}

function TwoCopyLandscapeSheet({
  data,
  variant,
}: {
  data: DeliveryNoteData;
  variant: SheetVariant;
}) {
  const [layoutPref, setLayoutPref] = useState<PrintLayoutPreference>("auto");
  const [overflowsLandscape, setOverflowsLandscape] = useState(false);
  const probeCopyRef = useRef<HTMLDivElement | null>(null);
  const probeRulerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const copyEl = probeCopyRef.current;
    const rulerEl = probeRulerRef.current;
    if (!copyEl || !rulerEl) return;
    const maxLandscapeHeight = rulerEl.offsetHeight;
    if (maxLandscapeHeight > 0) {
      setOverflowsLandscape(copyEl.scrollHeight > maxLandscapeHeight);
    }
  }, [data, variant]);

  const resolvedLayout: ResolvedPrintLayout =
    layoutPref === "auto"
      ? overflowsLandscape
        ? "portrait"
        : "landscape"
      : layoutPref;

  return (
    <div className="space-y-2 print:space-y-0">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 bg-slate-50/80 px-3 py-1.5 text-[11px] text-slate-600 print:hidden">
        <span>
          Paper Layout:{" "}
          <strong className="font-semibold text-slate-800">
            {resolvedLayout === "portrait"
              ? "A4 Portrait · 2 Pages (1 copy/page)"
              : "A4 Landscape · 1 Page (2 copies)"}
          </strong>
          {layoutPref === "auto" && overflowsLandscape ? (
            <span className="ml-1.5 text-sky-700">
              (auto-switched — list exceeds A4 landscape height)
            </span>
          ) : null}
        </span>
        <div className="flex items-center rounded-md border border-slate-200 bg-white p-0.5">
          {(
            [
              { value: "auto", label: "Auto" },
              { value: "landscape", label: "Landscape" },
              { value: "portrait", label: "Portrait (2p)" },
            ] as const
          ).map((opt) => (
            <button
              key={opt.value}
              type="button"
              onClick={() => setLayoutPref(opt.value)}
              className={cn(
                "rounded px-2 py-0.5 text-[10.5px] font-medium transition-colors",
                layoutPref === opt.value
                  ? "bg-slate-900 text-white"
                  : "text-slate-600 hover:text-slate-900",
              )}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </div>

      {/* Offscreen probe at exact A4 Landscape half-sheet column width (130.5mm) vs 194mm printable height */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed -left-[9999px] top-0 flex items-start opacity-0 print:hidden"
      >
        <div ref={probeCopyRef} style={{ width: "130.5mm" }}>
          <DocumentCopy data={data} variant={variant} measureOnly />
        </div>
        <div ref={probeRulerRef} style={{ width: "1px", height: "194mm" }} />
      </div>

      {resolvedLayout === "portrait" ? (
        <div
          data-print-orientation="portrait"
          data-print-filename={buildDeliveryNoteFilename(
            data.toName,
            data.deploymentNo,
            variant === "cancellation",
          )}
          className="delivery-note-printable mx-auto max-w-[210mm] space-y-5 bg-slate-100/70 p-3 print:m-0 print:w-full print:max-w-none print:space-y-0 print:bg-white print:p-0"
        >
          <div className="delivery-note-portrait-page rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-[12mm] print:rounded-none print:border-0 print:px-[14mm] print:py-[12mm] print:shadow-none">
            <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1 text-[10px] font-medium text-slate-400 print:hidden">
              <span>Page 1 of 2 · Original Copy</span>
              <span>A4 Portrait</span>
            </div>
            <DocumentCopy data={data} variant={variant} layout="portrait" />
          </div>
          <div className="rounded-lg border border-slate-200 bg-white p-3 shadow-sm sm:p-[12mm] print:rounded-none print:border-0 print:px-[14mm] print:py-[12mm] print:shadow-none">
            <div className="mb-2 flex items-center justify-between border-b border-slate-100 pb-1 text-[10px] font-medium text-slate-400 print:hidden">
              <span>Page 2 of 2 · Second Copy</span>
              <span>A4 Portrait</span>
            </div>
            <DocumentCopy data={data} variant={variant} layout="portrait" />
          </div>
        </div>
      ) : (
        <div
          data-print-orientation="landscape"
          data-print-filename={buildDeliveryNoteFilename(
            data.toName,
            data.deploymentNo,
            variant === "cancellation",
          )}
          className="delivery-note-printable mx-auto bg-white p-2 pb-6 sm:p-4 sm:pb-6 print:m-0 print:w-full print:rounded-none print:border-0 print:px-[10mm] print:py-[6mm] print:shadow-none"
        >
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-0 print:grid-cols-2 print:gap-0 print:border-none">
            <div className="min-w-0 h-full lg:pr-10 print:pr-[8mm]">
              <DocumentCopy data={data} variant={variant} layout="landscape" />
            </div>
            <div className="min-w-0 h-full lg:pl-10 print:pl-[8mm]">
              <DocumentCopy data={data} variant={variant} layout="landscape" />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

/** Printable 2-copy side-by-side landscape Delivery Note matching the KOOMPI reference PDF. */
export function DeliveryNoteSheet({ data }: { data: DeliveryNoteData }) {
  return <TwoCopyLandscapeSheet data={data} variant="delivery" />;
}

/** Printable 2-copy side-by-side landscape Cancellation Confirmation Note. */
export function CancellationNoteSheet({ data }: { data: DeliveryNoteData }) {
  return <TwoCopyLandscapeSheet data={data} variant="cancellation" />;
}
