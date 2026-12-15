"use client";
import Image from "next/image";
import { getAllocationTypeMeta } from "@/modules/deployments/allocation-types";
import koompiLogo from "../../../public/koompi-logo-charcoal.png";

export interface DeliveryNoteItemRow {
  name: string;
  qty: number;
  remarkLines: string[];
}

export interface DeliveryNoteData {
  deploymentNo: string;
  allocationType?: string | null;
  date: string;
  toName: string;
  contactPerson: string;
  phoneNumber: string;
  province: string;
  address: string;
  items: DeliveryNoteItemRow[];
  koompiRepName?: string | null;
  schoolRepName?: string | null;
  signedAtLabel?: string | null;
  note?: string | null;
  cancelledAt?: string | null;
  cancelReason?: string | null;
  originalItemCount?: number | null;
}

const PRINT_ROOT_ID = "koompi-print-root";

export function triggerDeliveryNotePrint(inModal = false) {
  if (typeof window === "undefined") return;

  const existingRoot = document.getElementById(PRINT_ROOT_ID);
  if (existingRoot) existingRoot.remove();

  const modalPrintable = document.querySelector<HTMLElement>(
    '[data-slot="dialog-content"] .delivery-note-printable',
  );
  const sourcePrintable =
    (inModal ? modalPrintable : null) ??
    modalPrintable ??
    document.querySelector<HTMLElement>(".delivery-note-printable");

  if (sourcePrintable) {
    const printRoot = document.createElement("div");
    printRoot.id = PRINT_ROOT_ID;
    printRoot.appendChild(sourcePrintable.cloneNode(true));
    document.body.appendChild(printRoot);
  }

  document.body.classList.add("print-delivery-note");
  if (inModal) {
    document.body.classList.add("print-delivery-note-modal");
  }

  const cleanup = () => {
    document.body.classList.remove("print-delivery-note");
    document.body.classList.remove("print-delivery-note-modal");
    document.getElementById(PRINT_ROOT_ID)?.remove();
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

type SheetVariant = "delivery" | "cancellation";

function DocumentCopy({
  data,
  variant,
}: {
  data: DeliveryNoteData;
  variant: SheetVariant;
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
    <div className="relative flex min-h-[168mm] flex-col justify-between bg-white text-[11px] leading-snug text-slate-900 border-none shadow-none print:min-h-[174mm]">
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
        <div className="grid grid-cols-[1.55fr_0.95fr] gap-4 pb-5">
          <div className="space-y-1">
            <div className="grid grid-cols-[92px_1fr] gap-2">
              <span className="font-semibold text-slate-900">From:</span>
              <span className="whitespace-nowrap">KOOMPI Co., Ltd.</span>
            </div>
            <div className="grid grid-cols-[92px_1fr] gap-2">
              <span className="font-semibold text-slate-900">
                Phone Number:
              </span>
              <span className="whitespace-nowrap">069551651 / 077990887</span>
            </div>
            <div className="grid grid-cols-[92px_1fr] gap-2">
              <span className="font-semibold text-slate-900">Address:</span>
              <span className="text-[10.5px] leading-tight text-slate-700">
                #92E1, Rooftop &amp; Floor 2 Room A&amp;B, St 19, Chey Chumnes,
                Khan Daun Penh, Phnom Penh, Cambodia
              </span>
            </div>
          </div>

          <div className="space-y-1">
            <div className="grid grid-cols-[44px_1fr] gap-1.5">
              <span className="font-semibold text-slate-900">Date:</span>
              <span className="whitespace-nowrap border-b border-slate-300 pb-0.3 font-mono text-[10.5px] text-slate-900">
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
        <table className="w-full border-collapse border border-slate-500 text-[10.5px] pb-5">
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

      {/* Seen and Acknowledged signature footer */}
      <div className="grid w-full grid-cols-2 items-end gap-10 pt-8 text-center text-[10.5px]">
        <div>
          <p className="text-[9px] text-slate-500">Acknowledged By</p>
          <p className="font-bold text-slate-900">KOOMPI Representative</p>
          <div className="mx-auto mt-14 w-40 border-b border-slate-300" />
        </div>
        <div>
          <p className="text-[9px] text-slate-500">Acknowledged By</p>
          <p className="font-bold text-slate-900">
            {typeMeta.representativeTitle}
          </p>
          <div className="mx-auto mt-14 w-44 border-b border-slate-300" />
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
  return (
    <div className="delivery-note-printable mx-auto bg-white p-4 pb-6 print:m-0 print:w-full print:rounded-none print:border-0 print:px-[10mm] print:py-[6mm] print:shadow-none">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-0 print:grid-cols-2 print:gap-0 print:border-none">
        <div className="h-full lg:pr-10 print:pr-[8mm]">
          <DocumentCopy data={data} variant={variant} />
        </div>
        <div className="h-full lg:pl-10 print:pl-[8mm]">
          <DocumentCopy data={data} variant={variant} />
        </div>
      </div>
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
