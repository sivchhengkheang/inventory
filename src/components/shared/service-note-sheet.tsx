"use client";

import Image from "next/image";
import { triggerDeliveryNotePrint } from "@/components/shared/delivery-note-sheet";
import { getAllocationTypeMeta } from "@/modules/deployments/allocation-types";
import { formatCurrency, formatDate } from "@/lib/utils";
import koompiLogo from "../../../public/koompi-logo-charcoal.png";

export { triggerDeliveryNotePrint as triggerServiceNotePrint };

export interface ServiceNoteData {
  ticketNo: string;
  status: string;
  decision: string;
  reportedIssue: string;
  collectedAt: Date | string;
  closedAt: Date | string | null;
  cancelledAt?: Date | string | null;
  cancelReason?: string | null;
  inspectionNotes: string | null;
  qcNotes: string | null;
  repairFee?: string | null;
  recipientName?: string | null;
  recipientPhone?: string | null;
  returnSignedBy?: string | null;
  returnContactPhone?: string | null;
  school: {
    name: string;
    focalPerson: string | null;
    phone: string | null;
    province?: string | null;
  } | null;
  station: { stationCode: string } | null;
  originLocation?: { name: string } | null;
  technician?: { name: string } | null;
  componentUnit: {
    serialNumber: string;
    item: { name: string };
    deployment?: {
      deploymentNo: string;
      allocationType: string;
    } | null;
  };
  partUsages: Array<{
    id: string;
    quantity: number;
    unitCost: string | null;
    item: { name: string };
    componentUnit?: { serialNumber: string } | null;
  }>;
  replacement: {
    replacementType: string;
    newComponent: {
      serialNumber: string;
      item: { name: string };
    };
  } | null;
}

function resolveDocTitle(data: ServiceNoteData) {
  if (data.cancelledAt) return "SERVICE CANCELLATION";
  if (data.replacement) return "SERVICE REPLACEMENT";
  if (data.status === "CLOSED") return "SERVICE RETURN NOTE";
  return "SERVICE COLLECTION";
}

function ServiceNoteCopy({ data }: { data: ServiceNoteData }) {
  const isCancelled = Boolean(data.cancelledAt);
  const typeMeta = getAllocationTypeMeta(
    data.componentUnit.deployment?.allocationType ?? (data.school ? "SCHOOL" : "SALE"),
  );

  const recipientOrg =
    data.school?.name ??
    data.recipientName ??
    data.originLocation?.name ??
    "External Recipient";
  const contactPerson =
    data.returnSignedBy ??
    data.school?.focalPerson ??
    data.recipientName ??
    "—";
  const contactPhone =
    data.returnContactPhone ??
    data.recipientPhone ??
    data.school?.phone ??
    "—";
  const locationLine = data.station
    ? `${data.station.stationCode}${data.school?.province ? ` · ${data.school.province}` : ""}`
    : data.school?.province ?? data.originLocation?.name ?? "—";

  const noteDate = isCancelled
    ? data.cancelledAt
    : data.closedAt ?? data.collectedAt;

  const partsCost = data.partUsages.reduce(
    (sum, p) => sum + (p.unitCost ? Number(p.unitCost) * p.quantity : 0),
    0,
  );
  const feeAmount = data.repairFee ? Number(data.repairFee) : 0;
  const totalCharges = partsCost + feeAmount;

  let rowIndex = 0;

  return (
    <div className="flex h-full flex-col justify-between text-[11px] leading-snug text-slate-800">
      <div>
        <div className="flex items-start justify-between gap-4 pb-3">
          <Image
            src={koompiLogo}
            alt="KOOMPI"
            className="h-7 w-auto object-contain"
            priority
          />
          <div className="text-right">
            <h2 className="text-lg font-extrabold uppercase tracking-wider text-slate-900">
              {resolveDocTitle(data)}
            </h2>
            <p className="font-mono text-[10px] font-semibold text-slate-500">
              {data.ticketNo}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 border-b border-slate-200 pb-3 sm:grid-cols-[1.55fr_1fr] sm:gap-4 print:grid-cols-[1.55fr_1fr] print:gap-4">
          <div className="min-w-0 space-y-1">
            <div className="grid grid-cols-[88px_1fr] gap-2">
              <span className="font-semibold text-slate-900">From:</span>
              <span className="sm:whitespace-nowrap print:whitespace-nowrap">KOOMPI Co., Ltd.</span>
            </div>
            <div className="grid grid-cols-[88px_1fr] gap-2">
              <span className="font-semibold text-slate-900">
                Phone Number:
              </span>
              <span className="sm:whitespace-nowrap print:whitespace-nowrap">069551651 / 077990887</span>
            </div>
            <div className="grid grid-cols-[88px_1fr] gap-2">
              <span className="font-semibold text-slate-900">Address:</span>
              <span className="text-[10px] leading-tight text-slate-700">
                #92E1, Rooftop &amp; Floor 2 Room A&amp;B, St 19, Chey Chumnes,
                Khan Daun Penh, Phnom Penh, Cambodia
              </span>
            </div>
          </div>

          <div className="min-w-0 space-y-1 text-left sm:text-right print:text-right">
            <div className="flex justify-start gap-2 border-b border-slate-200 pb-0.5 sm:justify-end print:justify-end">
              <span className="font-semibold text-slate-900">Date:</span>
              <span className="font-mono">{formatDate(noteDate)}</span>
            </div>
            <div className="flex justify-start gap-2 border-b border-slate-200 pb-0.5 sm:justify-end print:justify-end">
              <span className="font-semibold text-slate-900">Collected:</span>
              <span className="font-mono">{formatDate(data.collectedAt)}</span>
            </div>
            {data.technician ? (
              <div className="flex justify-start gap-2 sm:justify-end print:justify-end">
                <span className="font-semibold text-slate-900">Tech:</span>
                <span>{data.technician.name}</span>
              </div>
            ) : null}
          </div>
        </div>

        <div className="mt-2.5 space-y-1">
          <div className="grid grid-cols-[92px_1fr] gap-2 border-b border-slate-100 pb-0.5">
            <span className="font-semibold text-slate-900">To:</span>
            <span className="font-semibold text-slate-900">{recipientOrg}</span>
          </div>
          <div className="grid grid-cols-[92px_1fr] gap-2 border-b border-slate-100 pb-0.5">
            <span className="font-semibold text-slate-900">Contact:</span>
            <span>
              {contactPerson}
              {contactPhone !== "—" ? ` · ${contactPhone}` : ""}
            </span>
          </div>
          <div className="grid grid-cols-[92px_1fr] gap-2 border-b border-slate-100 pb-0.5">
            <span className="font-semibold text-slate-900">Location:</span>
            <span>{locationLine}</span>
          </div>
        </div>

        {isCancelled ? (
          <div className="mt-2.5 rounded border border-rose-300 bg-rose-50 px-2.5 py-1.5 text-[10px] text-rose-900">
            <span className="font-bold">SERVICE TICKET CANCELLED</span> ·
            Collected item restored to origin location.{" "}
            {data.cancelReason ? `Reason: ${data.cancelReason}` : ""}
          </div>
        ) : null}

        <table className="mt-3 w-full border-collapse text-[10.5px]">
          <thead>
            <tr className="bg-[#1e293b] text-white">
              <th className="w-8 border border-slate-700 px-1.5 py-1.5 text-center font-semibold">
                NO
              </th>
              <th className="border border-slate-700 px-2 py-1.5 text-left font-semibold">
                ITEM / SERIAL
              </th>
              <th className="border border-slate-700 px-2 py-1.5 text-left font-semibold">
                SERVICE DETAILS
              </th>
              <th className="w-20 border border-slate-700 px-2 py-1.5 text-right font-semibold">
                AMOUNT
              </th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td className="border border-slate-300 px-1.5 py-1.5 text-center font-mono">
                {++rowIndex}
              </td>
              <td className="border border-slate-300 px-2 py-1.5 align-top">
                <p className="font-semibold text-slate-900">
                  {data.componentUnit.item.name}
                </p>
                <p className="font-mono text-[9.5px] text-slate-600">
                  S/N: {data.componentUnit.serialNumber}
                </p>
              </td>
              <td className="border border-slate-300 px-2 py-1.5 align-top text-[10px] text-slate-700">
                <p>
                  <span className="font-semibold">Issue:</span>{" "}
                  {data.reportedIssue}
                </p>
                {data.inspectionNotes ? (
                  <p className="mt-0.5">
                    <span className="font-semibold">Check:</span>{" "}
                    {data.inspectionNotes}
                  </p>
                ) : null}
                {data.qcNotes ? (
                  <p className="mt-0.5">
                    <span className="font-semibold">QC:</span> {data.qcNotes}
                  </p>
                ) : null}
              </td>
              <td className="border border-slate-300 px-2 py-1.5 text-right font-mono align-top">
                {feeAmount > 0 ? formatCurrency(feeAmount) : "—"}
              </td>
            </tr>

            {data.replacement ? (
              <tr>
                <td className="border border-slate-300 px-1.5 py-1.5 text-center font-mono">
                  {++rowIndex}
                </td>
                <td className="border border-slate-300 px-2 py-1.5 align-top">
                  <p className="font-semibold text-slate-900">
                    {data.replacement.newComponent.item.name}
                  </p>
                  <p className="font-mono text-[9.5px] text-emerald-700">
                    New S/N: {data.replacement.newComponent.serialNumber}
                  </p>
                </td>
                <td className="border border-slate-300 px-2 py-1.5 align-top text-[10px] text-slate-700">
                  Replacement Unit Issued (
                  {data.replacement.replacementType.replaceAll("_", " ")})
                </td>
                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono align-top">
                  —
                </td>
              </tr>
            ) : null}

            {data.partUsages.map((part) => {
              const lineAmount = part.unitCost
                ? Number(part.unitCost) * part.quantity
                : null;
              return (
                <tr key={part.id}>
                  <td className="border border-slate-300 px-1.5 py-1 text-center font-mono">
                    {++rowIndex}
                  </td>
                  <td className="border border-slate-300 px-2 py-1">
                    <p className="font-medium text-slate-900">
                      {part.item.name}
                    </p>
                    <p className="font-mono text-[9.5px] text-slate-500">
                      {part.componentUnit
                        ? `S/N: ${part.componentUnit.serialNumber}`
                        : "Spare part"}
                    </p>
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-[10px] text-slate-700">
                    Qty: {part.quantity}
                  </td>
                  <td className="border border-slate-300 px-2 py-1 text-right font-mono">
                    {lineAmount !== null ? formatCurrency(lineAmount) : "—"}
                  </td>
                </tr>
              );
            })}

            {totalCharges > 0 ? (
              <tr className="bg-slate-50 font-semibold">
                <td
                  colSpan={3}
                  className="border border-slate-300 px-2 py-1.5 text-right text-slate-800"
                >
                  Total Service Charges
                </td>
                <td className="border border-slate-300 px-2 py-1.5 text-right font-mono text-slate-900">
                  {formatCurrency(totalCharges)}
                </td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>

      <div className="grid w-full grid-cols-2 items-end gap-10 pt-8 text-center text-[10.5px]">
        <div>
          <p className="text-[9px] text-slate-500">Acknowledged By</p>
          <p className="font-bold text-slate-900">KOOMPI Representative</p>
          {data.technician ? (
            <p className="mt-1 text-[9.5px] text-slate-600">
              {data.technician.name}
            </p>
          ) : null}
          <div className="mx-auto mt-12 w-40 border-b border-slate-300" />
        </div>
        <div>
          <p className="text-[9px] text-slate-500">Acknowledged By</p>
          <p className="font-bold text-slate-900">
            {typeMeta.representativeTitle}
          </p>
          {data.returnSignedBy ? (
            <p className="mt-1 text-[9.5px] text-slate-600">
              {data.returnSignedBy}
            </p>
          ) : null}
          <div className="mx-auto mt-12 w-40 border-b border-slate-300" />
        </div>
      </div>
    </div>
  );
}

export function ServiceNoteSheet({ data }: { data: ServiceNoteData }) {
  return (
    <div className="delivery-note-printable mx-auto bg-white p-4 pb-6 print:m-0 print:w-full print:rounded-none print:border-0 print:px-[10mm] print:py-[6mm] print:shadow-none">
      <div className="grid grid-cols-1 gap-8 print:grid-cols-2 print:gap-[14mm]">
        <div className="min-w-0 print:border-r print:border-dashed print:border-slate-300 print:pr-5">
          <ServiceNoteCopy data={data} />
        </div>
        <div className="hidden min-w-0 print:block">
          <ServiceNoteCopy data={data} />
        </div>
      </div>
    </div>
  );
}
