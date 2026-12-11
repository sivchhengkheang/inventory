"use client";
import Image from "next/image";
import koompiLogo from "../../../public/koompi-logo.png";

export interface DeliveryNoteItemRow {
  name: string;
  qty: number;
  remarkLines: string[];
}

export interface DeliveryNoteData {
  deploymentNo: string;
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
}

export function triggerDeliveryNotePrint(inModal = false) {
  if (typeof window === "undefined") return;
  document.body.classList.add("print-delivery-note");
  if (inModal) {
    document.body.classList.add("print-delivery-note-modal");
  }
  const cleanup = () => {
    document.body.classList.remove("print-delivery-note");
    document.body.classList.remove("print-delivery-note-modal");
    window.removeEventListener("afterprint", cleanup);
  };
  window.addEventListener("afterprint", cleanup);
  window.print();
}

function DeliveryNoteCopy({ data }: { data: DeliveryNoteData }) {
  const cleanAddress =
    data.address && !/^https?:\/\//i.test(data.address.trim())
      ? data.address.trim()
      : "";
  const locationValue = data.province || cleanAddress || "—";

  return (
    <div className="relative flex h-[180mm] flex-col justify-between bg-white text-[11px] leading-snug text-slate-900 border-none shadow-none">
      <div>
        {/* Top brand + title bar */}
        <div className="flex items-start justify-between gap-4 pb-6">
          <div className="flex items-center gap-2">
            <Image src={koompiLogo} width={35} height={35} alt="logo" />

            <span className="text-[21px] font-black tracking-wide text-slate-900">
              KOOMPI
            </span>
          </div>
          <div className="text-right">
            <h3 className="text-[19px] font-extrabold tracking-tight text-slate-900">
              DELIVERY NOTE
            </h3>
          </div>
        </div>

        {/* From + Date */}
        <div className="grid grid-cols-[1.55fr_0.95fr] gap-4 pb-5">
          <div className="space-y-1">
            <div className="grid grid-cols-[92px_1fr] gap-2">
              <span className="font-semibold text-slate-900">From:</span>
              <span>KOOMPI Co., Ltd.</span>
            </div>
            <div className="grid grid-cols-[92px_1fr] gap-2">
              <span className="font-semibold text-slate-900">
                Phone Number:
              </span>
              <span>069551651 / 077990887</span>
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
              <span className="border-b border-slate-300 pb-0.3 font-mono text-slate-900 text-[10.5px]">
                {data.date}
              </span>
            </div>
          </div>
        </div>

        {/* Recipient / School To Block */}
        <div className="mb-4 max-w-[330px] space-y-1.5 pb-5">
          <div className="grid grid-cols-[96px_1fr] items-end gap-2">
            <span className="text-slate-800">To:</span>
            <span className="border-b border-slate-200 pb-0.3 font-semibold text-slate-900">
              {data.toName || "—"}
            </span>
          </div>
          <div className="grid grid-cols-[96px_1fr] items-end gap-2">
            <span className="text-slate-800">Contact Person:</span>
            <span className="border-b border-slate-200 pb-0.3 font-semibold text-slate-900">
              {data.contactPerson || "—"}
            </span>
          </div>
          <div className="grid grid-cols-[96px_1fr] items-end gap-2">
            <span className="text-slate-800">Phone Number:</span>
            <span className="border-b border-slate-200 pb-0.3 font-semibold tabular-nums text-slate-900">
              {data.phoneNumber || "—"}
            </span>
          </div>
          <div className="grid grid-cols-[96px_1fr] items-end gap-2">
            <span className="text-slate-800">Province:</span>
            <span className="border-b border-slate-200 pb-0.3 font-semibold text-slate-900">
              {locationValue}
            </span>
          </div>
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
            {data.items.map((row, idx) => (
              <tr key={`${row.name}-${idx}`} className="align-t">
                <td className="border border-slate-400 px-2 py-2 text-center font-semibold">
                  {idx + 1}
                </td>
                <td className="border border-slate-500 px-2.5 py-2 font-semibold text-slate-900">
                  {row.name}

                  {row.remarkLines.length > 0 ? (
                    <div className="space-y-0.5 text-[8px] text-slate-900 font-light">
                      {row.remarkLines.map((line, lIdx) => (
                        <div key={lIdx}>{line}</div>
                      ))}
                    </div>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="border border-slate-400 px-2 py-2 text-center font-bold tabular-nums items-center justify-center">
                  {row.qty}
                </td>
                <td className="border border-slate-400 px-2.5 py-2 text-[10px] leading-relaxed text-slate-800"></td>
              </tr>
            ))}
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
      <div className=" absolute grid grid-cols-2 gap-10 pt-3 text-center justify-center items-center text-[10.5px] -bottom-10 w-full">
        <div>
          <p className="text-slate-500 text-[9px]">Acknowledged By</p>
          <p className="font-bold text-slate-900">KOOMPI Representative</p>
          <div className="mx-auto mt-15 w-40 border-b border-slate-300" />
        </div>
        <div>
          <p className="text-slate-500 text-[9px]">Acknowledged By</p>
          <p className="font-bold text-slate-900">School Representative</p>
          <div className="mx-auto mt-15 w-44 border-b border-slate-300" />
        </div>
      </div>
    </div>
  );
}

/** Printable 2-copy side-by-side landscape Delivery Note matching the KOOMPI reference PDF. */
export function DeliveryNoteSheet({ data }: { data: DeliveryNoteData }) {
  return (
    <div className="delivery-note-printable mx-auto p-4 print:m-0  print:w-full print:border-0 print:pb-0 print:rounded-none print:shadow-none ">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2 lg:gap-0 print:grid-cols-2 print:gap-0 print:border-none min-h-full print:pt-5 print:shadow-b-none">
        <div className="lg:pr-10 print:pr-10 h-full">
          <DeliveryNoteCopy data={data} />
        </div>
        <div className="lg:pl-10 print:pl-10 h-full">
          <DeliveryNoteCopy data={data} />
        </div>
      </div>
    </div>
  );
}
