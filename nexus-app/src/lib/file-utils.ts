import Papa from "papaparse";
import * as XLSX from "xlsx";

export interface ParsedFile {
  rows: Record<string, unknown>[];
  columns: ColumnInfo[];
  fileName: string;
  fileContent: string; // base64
}

export interface ColumnInfo {
  name: string;
  type: "number" | "string" | "date";
  nullCount: number;
  sample: unknown[];
}

function inferType(values: unknown[]): "number" | "string" | "date" {
  const nonNull = values.filter((v) => v !== null && v !== undefined && v !== "");
  if (nonNull.length === 0) return "string";
  if (nonNull.every((v) => typeof v === "number" || (!isNaN(Number(v)) && String(v).trim() !== "")))
    return "number";
  if (nonNull.every((v) => !isNaN(Date.parse(String(v))))) return "date";
  return "string";
}

export async function parseFile(file: File): Promise<ParsedFile> {
  const arrayBuffer = await file.arrayBuffer();
  const uint8 = new Uint8Array(arrayBuffer);

  // base64 encode
  let binary = "";
  for (let i = 0; i < uint8.length; i++) binary += String.fromCharCode(uint8[i]);
  const fileContent = btoa(binary);

  let rows: Record<string, unknown>[] = [];

  if (file.name.endsWith(".csv")) {
    const text = new TextDecoder().decode(uint8);
    const result = Papa.parse<Record<string, unknown>>(text, {
      header: true,
      dynamicTyping: true,
      skipEmptyLines: true,
    });
    rows = result.data;
  } else {
    const wb = XLSX.read(uint8, { type: "array", cellDates: true });
    const ws = wb.Sheets[wb.SheetNames[0]];
    rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(ws, { defval: null });
  }

  const colNames = rows.length > 0 ? Object.keys(rows[0]) : [];
  const columns: ColumnInfo[] = colNames.map((name) => {
    const values = rows.map((r) => r[name]);
    const nonNull = values.filter((v) => v !== null && v !== undefined && v !== "");
    return {
      name,
      type: inferType(values),
      nullCount: values.length - nonNull.length,
      sample: nonNull.slice(0, 5),
    };
  });

  return { rows, columns, fileName: file.name, fileContent };
}

export function exportCSV(rows: Record<string, unknown>[], fileName: string) {
  const csv = Papa.unparse(rows);
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  downloadBlob(blob, fileName.replace(/\.(csv|xlsx)$/i, "") + "_nexus.csv");
}

export function exportExcel(rows: Record<string, unknown>[], fileName: string) {
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Sheet1");
  XLSX.writeFile(wb, fileName.replace(/\.(csv|xlsx)$/i, "") + "_nexus.xlsx");
}

function downloadBlob(blob: Blob, name: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  URL.revokeObjectURL(url);
}

export function computeMemorySize(rows: Record<string, unknown>[]): string {
  const bytes = new Blob([JSON.stringify(rows)]).size;
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function missingPercent(rows: Record<string, unknown>[], columns: ColumnInfo[]): string {
  if (!rows.length || !columns.length) return "0%";
  const totalCells = rows.length * columns.length;
  const missing = columns.reduce((acc, c) => acc + c.nullCount, 0);
  return `${((missing / totalCells) * 100).toFixed(1)}%`;
}
