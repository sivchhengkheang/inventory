import { readFile } from "node:fs/promises";
import path from "node:path";
import {
  PDFDocument,
  StandardFonts,
  rgb,
  type PDFFont,
  type PDFImage,
  type PDFPage,
} from "pdf-lib";
import { getAllocationTypeMeta } from "@/modules/deployments/allocation-types";
import type { DeliveryNoteData } from "@/modules/deployments/delivery-note-items";

const A4_WIDTH = 595.28;
const A4_HEIGHT = 841.89;

const SLATE_900 = rgb(15 / 255, 23 / 255, 42 / 255);
const SLATE_700 = rgb(51 / 255, 65 / 255, 85 / 255);
const SLATE_500 = rgb(100 / 255, 116 / 255, 139 / 255);
const SLATE_400 = rgb(148 / 255, 163 / 255, 184 / 255);
const SLATE_300 = rgb(203 / 255, 213 / 255, 225 / 255);
const SLATE_50 = rgb(248 / 255, 250 / 255, 252 / 255);
const HEADER_NAVY = rgb(30 / 255, 41 / 255, 59 / 255);
const ROSE_700 = rgb(190 / 255, 18 / 255, 60 / 255);
const WHITE = rgb(1, 1, 1);

/** Normalizes non-WinAnsi characters so standard Helvetica PDF fonts never fail. */
function toPdfText(input: string): string {
  return input
    .replace(/[\u2014\u2013]/g, "-")
    .replace(/[\u2022\u25CF]/g, "-")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\u2192/g, "->")
    .replace(/[^\x20-\x7E\xA0-\xFF]/g, " ");
}

function wrapText(
  text: string,
  font: PDFFont,
  fontSize: number,
  maxWidth: number,
): string[] {
  const safe = toPdfText(text);
  if (safe === "") return [""];

  const paragraphs = safe.split(/\r?\n/);
  const lines: string[] = [];

  for (const para of paragraphs) {
    const trimmed = para.trimEnd();
    if (!trimmed) {
      lines.push("");
      continue;
    }

    const words = trimmed.split(/\s+/);
    let current = "";

    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
        continue;
      }

      if (current) {
        lines.push(current);
        current = "";
      }

      if (font.widthOfTextAtSize(word, fontSize) <= maxWidth) {
        current = word;
      } else {
        // Hard-break long tokens (e.g., concatenated serial codes)
        let chunk = "";
        for (const ch of word) {
          const next = chunk + ch;
          if (font.widthOfTextAtSize(next, fontSize) > maxWidth && chunk) {
            lines.push(chunk);
            chunk = ch;
          } else {
            chunk = next;
          }
        }
        current = chunk;
      }
    }

    if (current) {
      lines.push(current);
    }
  }

  return lines.length > 0 ? lines : [""];
}

interface TableRowLayout {
  indexLabel: string;
  titleLines: string[];
  remarkBlocks: Array<{ lines: string[]; blank?: boolean }>;
  qtyLabel: string;
  remarkColLabel: string;
  rowHeight: number;
  isCancellation?: boolean;
}

interface CopyLayout {
  rows: TableRowLayout[];
  noteLines: string[];
  addressLines: string[];
  recipientFields: Array<{ label: string; valueLines: string[] }>;
  totalContentHeight: number;
}

function buildCopyLayout(
  data: DeliveryNoteData,
  copyWidth: number,
  fontRegular: PDFFont,
  fontBold: PDFFont,
): CopyLayout {
  const isCancellation = Boolean(data.cancelledAt);
  const colNoW = 24;
  const colQtyW = 28;
  const colRemarkW = Math.max(52, copyWidth * 0.16);
  const colItemsW = copyWidth - colNoW - colQtyW - colRemarkW;
  const itemTextW = colItemsW - 12;

  const addressLines = wrapText(
    "#92E1, Rooftop & Floor 2 Room A&B, St 19, Chey Chumnes, Khan Daun Penh, Phnom Penh, Cambodia",
    fontRegular,
    7.5,
    copyWidth * 0.62 - 68,
  );

  const cleanAddress =
    data.address && !/^https?:\/\//i.test(data.address.trim())
      ? data.address.trim()
      : "";
  const locationValue = (data.province || cleanAddress || "").trim();

  const rawFields: Array<{ label: string; value: string }> = [
    { label: "To:", value: data.toName?.trim() || "" },
    { label: "Contact Person:", value: data.contactPerson?.trim() || "" },
    { label: "Phone Number:", value: data.phoneNumber?.trim() || "" },
    { label: "Province:", value: locationValue },
  ].filter((f) => Boolean(f.value));

  const recipientValueW = Math.min(240, copyWidth - 78) - 2;
  const recipientFields = rawFields.map((f) => ({
    label: f.label,
    valueLines: wrapText(f.value, fontBold, 8.5, recipientValueW),
  }));

  const rows: TableRowLayout[] = [];
  if (isCancellation) {
    const titleLines = wrapText(
      `Deployment Cancelled - ${data.deploymentNo}`,
      fontBold,
      8.5,
      itemTextW,
    );
    const subLines = wrapText(
      `This deployment has been cancelled and all items (${data.originalItemCount ?? 0} unit(s)) have been returned to KOOMPI stock.`,
      fontRegular,
      7.2,
      itemTextW,
    );
    const reasonLines = data.cancelReason
      ? wrapText(`Reason: ${data.cancelReason}`, fontRegular, 7.2, itemTextW)
      : [];
    const remarkBlocks = [
      { lines: subLines },
      ...(reasonLines.length > 0 ? [{ lines: reasonLines }] : []),
    ];
    const lineCount =
      titleLines.length * 10.5 +
      remarkBlocks.reduce((acc, b) => acc + b.lines.length * 8.8 + 2, 0);
    rows.push({
      indexLabel: "1",
      titleLines,
      remarkBlocks,
      qtyLabel: "0",
      remarkColLabel: "Cancelled",
      rowHeight: Math.max(24, lineCount + 10),
      isCancellation: true,
    });
  } else {
    data.items.forEach((item, idx) => {
      const titleLines = wrapText(item.name, fontBold, 8.5, itemTextW);
      const remarkBlocks: Array<{ lines: string[]; blank?: boolean }> = [];
      for (const rLine of item.remarkLines) {
        if (rLine === "") {
          remarkBlocks.push({ lines: [], blank: true });
        } else {
          remarkBlocks.push({
            lines: wrapText(rLine, fontRegular, 6.8, itemTextW),
          });
        }
      }
      const blocksH = remarkBlocks.reduce(
        (sum, b) => sum + (b.blank ? 4 : b.lines.length * 8.2),
        0,
      );
      const height =
        titleLines.length * 10.5 +
        (remarkBlocks.length > 0 ? 3 + blocksH : 0) +
        10;
      rows.push({
        indexLabel: String(idx + 1),
        titleLines,
        remarkBlocks,
        qtyLabel: String(item.qty),
        remarkColLabel: "",
        rowHeight: Math.max(22, height),
      });
    });
  }

  const noteLines = data.note
    ? wrapText(`Note: ${data.note}`, fontRegular, 7.5, copyWidth - 12)
    : [];
  const noteRowH = noteLines.length > 0 ? noteLines.length * 9.5 + 8 : 0;

  const headerLogoH = 34;
  const fromBlockH = Math.max(32, 20 + addressLines.length * 9.2) + 12;
  const recipientH =
    recipientFields.reduce(
      (sum, f) => sum + Math.max(12, f.valueLines.length * 10.5) + 3,
      0,
    ) + (recipientFields.length > 0 ? 10 : 0);
  const tableHeaderH = 19;
  const rowsH = rows.reduce((sum, r) => sum + r.rowHeight, 0);
  const signatureH = 74;

  const totalContentHeight =
    headerLogoH +
    fromBlockH +
    recipientH +
    tableHeaderH +
    rowsH +
    noteRowH +
    signatureH;

  return {
    rows,
    noteLines,
    addressLines,
    recipientFields,
    totalContentHeight,
  };
}

function drawDocumentCopy(params: {
  page: PDFPage;
  x: number;
  topY: number;
  bottomY: number;
  width: number;
  data: DeliveryNoteData;
  layout: CopyLayout;
  fontRegular: PDFFont;
  fontBold: PDFFont;
  logoImage: PDFImage | null;
}) {
  const {
    page,
    x,
    topY,
    bottomY,
    width,
    data,
    layout,
    fontRegular,
    fontBold,
    logoImage,
  } = params;
  const isCancellation = Boolean(data.cancelledAt);
  const typeMeta = getAllocationTypeMeta(data.allocationType);
  const displayDate = isCancellation ? data.cancelledAt || data.date : data.date;

  let cursorY = topY;

  // 1. Top Brand Logo + Title
  if (logoImage) {
    const logoWidth = 86;
    const logoHeight = (logoImage.height / logoImage.width) * logoWidth;
    page.drawImage(logoImage, {
      x,
      y: cursorY - logoHeight + 4,
      width: logoWidth,
      height: logoHeight,
    });
  } else {
    page.drawText("KOOMPI", {
      x,
      y: cursorY - 14,
      size: 14,
      font: fontBold,
      color: SLATE_900,
    });
  }

  const titleText = isCancellation ? "CANCELLATION NOTE" : "DELIVERY NOTE";
  const titleW = fontBold.widthOfTextAtSize(titleText, 14);
  page.drawText(titleText, {
    x: x + width - titleW,
    y: cursorY - 13,
    size: 14,
    font: fontBold,
    color: isCancellation ? ROSE_700 : SLATE_700,
  });

  if (isCancellation) {
    const depText = toPdfText(data.deploymentNo);
    const depW = fontBold.widthOfTextAtSize(depText, 8);
    page.drawText(depText, {
      x: x + width - depW,
      y: cursorY - 23,
      size: 8,
      font: fontBold,
      color: SLATE_500,
    });
  }

  cursorY -= 34;

  // 2. From Block + Date
  const leftColLabelW = 64;
  const dateBlockX = x + width * 0.64;

  const drawFromRow = (label: string, value: string, y: number) => {
    page.drawText(label, { x, y, size: 8, font: fontBold, color: SLATE_900 });
    page.drawText(toPdfText(value), {
      x: x + leftColLabelW,
      y,
      size: 8,
      font: fontRegular,
      color: SLATE_900,
    });
  };

  drawFromRow("From:", "KOOMPI Co., Ltd.", cursorY);
  page.drawText("Date:", {
    x: dateBlockX,
    y: cursorY,
    size: 8,
    font: fontBold,
    color: SLATE_900,
  });
  page.drawText(toPdfText(displayDate), {
    x: dateBlockX + 26,
    y: cursorY,
    size: 8,
    font: fontRegular,
    color: SLATE_900,
  });
  page.drawLine({
    start: { x: dateBlockX + 26, y: cursorY - 2.5 },
    end: { x: x + width, y: cursorY - 2.5 },
    thickness: 0.6,
    color: SLATE_300,
  });

  cursorY -= 11;
  drawFromRow("Phone Number:", "069551651 / 077990887", cursorY);

  cursorY -= 11;
  page.drawText("Address:", {
    x,
    y: cursorY,
    size: 8,
    font: fontBold,
    color: SLATE_900,
  });
  for (const line of layout.addressLines) {
    page.drawText(line, {
      x: x + leftColLabelW,
      y: cursorY,
      size: 7.5,
      font: fontRegular,
      color: SLATE_700,
    });
    cursorY -= 9.2;
  }

  cursorY -= 8;

  // 3. Recipient Block
  const recLabelW = 72;
  const recUnderlineEnd = x + Math.min(248, width * 0.72);
  for (const field of layout.recipientFields) {
    page.drawText(field.label, {
      x,
      y: cursorY,
      size: 8,
      font: fontRegular,
      color: SLATE_700,
    });
    for (const vLine of field.valueLines) {
      page.drawText(vLine, {
        x: x + recLabelW,
        y: cursorY,
        size: 8.5,
        font: fontBold,
        color: SLATE_900,
      });
      cursorY -= 10.5;
    }
    page.drawLine({
      start: { x: x + recLabelW, y: cursorY + 8 },
      end: { x: recUnderlineEnd, y: cursorY + 8 },
      thickness: 0.5,
      color: SLATE_300,
    });
    cursorY -= 3;
  }
  if (layout.recipientFields.length > 0) {
    cursorY -= 6;
  }

  // 4. Items Table
  const colNoW = 24;
  const colQtyW = 28;
  const colRemarkW = Math.max(52, width * 0.16);
  const colItemsW = width - colNoW - colQtyW - colRemarkW;
  const tableHeaderH = 19;

  page.drawRectangle({
    x,
    y: cursorY - tableHeaderH,
    width,
    height: tableHeaderH,
    color: HEADER_NAVY,
    borderColor: SLATE_500,
    borderWidth: 0.7,
  });

  const drawCenteredHeader = (text: string, colX: number, colW: number) => {
    const tw = fontBold.widthOfTextAtSize(text, 8);
    page.drawText(text, {
      x: colX + (colW - tw) / 2,
      y: cursorY - 12.5,
      size: 8,
      font: fontBold,
      color: WHITE,
    });
  };

  drawCenteredHeader("NO", x, colNoW);
  drawCenteredHeader("ITEMS", x + colNoW, colItemsW);
  drawCenteredHeader("QTY", x + colNoW + colItemsW, colQtyW);
  drawCenteredHeader("REMARK", x + colNoW + colItemsW + colQtyW, colRemarkW);

  // Header column dividers
  for (const dx of [colNoW, colNoW + colItemsW, colNoW + colItemsW + colQtyW]) {
    page.drawLine({
      start: { x: x + dx, y: cursorY },
      end: { x: x + dx, y: cursorY - tableHeaderH },
      thickness: 0.6,
      color: SLATE_500,
    });
  }

  cursorY -= tableHeaderH;

  for (const row of layout.rows) {
    const rowTop = cursorY;
    const rowBottom = rowTop - row.rowHeight;

    page.drawRectangle({
      x,
      y: rowBottom,
      width,
      height: row.rowHeight,
      borderColor: SLATE_400,
      borderWidth: 0.6,
    });

    for (const dx of [colNoW, colNoW + colItemsW, colNoW + colItemsW + colQtyW]) {
      page.drawLine({
        start: { x: x + dx, y: rowTop },
        end: { x: x + dx, y: rowBottom },
        thickness: 0.6,
        color: SLATE_400,
      });
    }

    // NO
    const noW = fontBold.widthOfTextAtSize(row.indexLabel, 8);
    page.drawText(row.indexLabel, {
      x: x + (colNoW - noW) / 2,
      y: rowTop - 12.5,
      size: 8,
      font: fontBold,
      color: SLATE_900,
    });

    // ITEMS
    let itemY = rowTop - 12;
    for (const tLine of row.titleLines) {
      page.drawText(tLine, {
        x: x + colNoW + 6,
        y: itemY,
        size: 8.5,
        font: fontBold,
        color: row.isCancellation ? ROSE_700 : SLATE_900,
      });
      itemY -= 10.5;
    }

    if (row.remarkBlocks.length > 0) {
      itemY -= 1.5;
      for (const block of row.remarkBlocks) {
        if (block.blank) {
          itemY -= 4;
          continue;
        }
        for (const rLine of block.lines) {
          page.drawText(rLine, {
            x: x + colNoW + 6,
            y: itemY,
            size: 6.8,
            font: fontRegular,
            color: row.isCancellation ? SLATE_700 : SLATE_900,
          });
          itemY -= 8.2;
        }
      }
    }

    // QTY
    const qtyW = fontBold.widthOfTextAtSize(row.qtyLabel, 8.5);
    page.drawText(row.qtyLabel, {
      x: x + colNoW + colItemsW + (colQtyW - qtyW) / 2,
      y: rowTop - 12.5,
      size: 8.5,
      font: fontBold,
      color: SLATE_900,
    });

    // REMARK
    if (row.remarkColLabel) {
      const remW = fontBold.widthOfTextAtSize(row.remarkColLabel, 7.5);
      page.drawText(row.remarkColLabel, {
        x: x + colNoW + colItemsW + colQtyW + (colRemarkW - remW) / 2,
        y: rowTop - 12.5,
        size: 7.5,
        font: fontBold,
        color: ROSE_700,
      });
    }

    cursorY = rowBottom;
  }

  // Optional Note Row
  if (layout.noteLines.length > 0) {
    const noteH = layout.noteLines.length * 9.5 + 8;
    const noteBottom = cursorY - noteH;
    page.drawRectangle({
      x,
      y: noteBottom,
      width,
      height: noteH,
      color: SLATE_50,
      borderColor: SLATE_400,
      borderWidth: 0.6,
    });
    let noteY = cursorY - 11;
    for (const nLine of layout.noteLines) {
      page.drawText(nLine, {
        x: x + 6,
        y: noteY,
        size: 7.5,
        font: fontRegular,
        color: SLATE_700,
      });
      noteY -= 9.5;
    }
    cursorY = noteBottom;
  }

  // 5. Signature Footer (anchored at bottomY unless content pushed close)
  const sigBaseY = Math.min(cursorY - 58, bottomY + 14);
  const leftSigCenter = x + width * 0.24;
  const rightSigCenter = x + width * 0.76;

  const drawCenteredText = (
    text: string,
    centerX: number,
    y: number,
    size: number,
    font: PDFFont,
    color: typeof SLATE_900,
  ) => {
    const safe = toPdfText(text);
    const tw = font.widthOfTextAtSize(safe, size);
    page.drawText(safe, {
      x: centerX - tw / 2,
      y,
      size,
      font,
      color,
    });
  };

  drawCenteredText("Acknowledged By", leftSigCenter, sigBaseY + 42, 7, fontRegular, SLATE_500);
  drawCenteredText("KOOMPI Representative", leftSigCenter, sigBaseY + 32, 8.2, fontBold, SLATE_900);
  page.drawLine({
    start: { x: leftSigCenter - 58, y: sigBaseY },
    end: { x: leftSigCenter + 58, y: sigBaseY },
    thickness: 0.7,
    color: SLATE_300,
  });

  drawCenteredText("Acknowledged By", rightSigCenter, sigBaseY + 42, 7, fontRegular, SLATE_500);
  drawCenteredText(
    typeMeta.representativeTitle,
    rightSigCenter,
    sigBaseY + 32,
    8.2,
    fontBold,
    SLATE_900,
  );
  page.drawLine({
    start: { x: rightSigCenter - 62, y: sigBaseY },
    end: { x: rightSigCenter + 62, y: sigBaseY },
    thickness: 0.7,
    color: SLATE_300,
  });
}

let cachedLogoBytes: Uint8Array | null | undefined;

async function getLogoBytes(): Promise<Uint8Array | null> {
  if (cachedLogoBytes !== undefined) return cachedLogoBytes;
  try {
    const logoPath = path.join(process.cwd(), "public", "koompi-logo-charcoal.png");
    cachedLogoBytes = new Uint8Array(await readFile(logoPath));
  } catch {
    cachedLogoBytes = null;
  }
  return cachedLogoBytes;
}

/**
 * Generates a downloadable PDF matching the 2-copy KOOMPI Delivery Note layout
 * (A4 Landscape 2-up when short, automatically switching to 2-page A4 Portrait when long).
 */
export async function generateDeliveryNotePdf(
  data: DeliveryNoteData,
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(`Delivery Note - ${data.deploymentNo}`);
  pdfDoc.setCreator("KOOMPI Stock Management");

  const [fontRegular, fontBold, logoBytes] = await Promise.all([
    pdfDoc.embedFont(StandardFonts.Helvetica),
    pdfDoc.embedFont(StandardFonts.HelveticaBold),
    getLogoBytes(),
  ]);

  const logoImage = logoBytes ? await pdfDoc.embedPng(logoBytes).catch(() => null) : null;

  // Probe A4 Landscape (2 copies side-by-side)
  const landscapeWidth = A4_HEIGHT;
  const landscapeHeight = A4_WIDTH;
  const landscapeMarginX = 28;
  const landscapeMarginY = 24;
  const landscapeGap = 44;
  const landscapeCopyWidth =
    (landscapeWidth - landscapeMarginX * 2 - landscapeGap) / 2;

  const landscapeLayout = buildCopyLayout(
    data,
    landscapeCopyWidth,
    fontRegular,
    fontBold,
  );
  const fitsLandscape =
    landscapeLayout.totalContentHeight <= landscapeHeight - landscapeMarginY * 2;

  if (fitsLandscape) {
    const page = pdfDoc.addPage([landscapeWidth, landscapeHeight]);
    const topY = landscapeHeight - landscapeMarginY;
    const bottomY = landscapeMarginY;

    drawDocumentCopy({
      page,
      x: landscapeMarginX,
      topY,
      bottomY,
      width: landscapeCopyWidth,
      data,
      layout: landscapeLayout,
      fontRegular,
      fontBold,
      logoImage,
    });
    drawDocumentCopy({
      page,
      x: landscapeMarginX + landscapeCopyWidth + landscapeGap,
      topY,
      bottomY,
      width: landscapeCopyWidth,
      data,
      layout: landscapeLayout,
      fontRegular,
      fontBold,
      logoImage,
    });
  } else {
    // 2-Page A4 Portrait (1 copy per page)
    const portraitMarginX = 40;
    const portraitMarginY = 36;
    const portraitCopyWidth = A4_WIDTH - portraitMarginX * 2;
    const portraitLayout = buildCopyLayout(
      data,
      portraitCopyWidth,
      fontRegular,
      fontBold,
    );
    const pageHeight = Math.max(
      A4_HEIGHT,
      portraitLayout.totalContentHeight + portraitMarginY * 2 + 20,
    );

    for (let copyIdx = 0; copyIdx < 2; copyIdx += 1) {
      const page = pdfDoc.addPage([A4_WIDTH, pageHeight]);
      drawDocumentCopy({
        page,
        x: portraitMarginX,
        topY: pageHeight - portraitMarginY,
        bottomY: portraitMarginY,
        width: portraitCopyWidth,
        data,
        layout: portraitLayout,
        fontRegular,
        fontBold,
        logoImage,
      });
    }
  }

  return pdfDoc.save();
}
