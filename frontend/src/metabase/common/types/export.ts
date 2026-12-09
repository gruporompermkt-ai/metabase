export type TableExportFormat = "csv" | "xlsx" | "json" | "pdf";
export type ExportFormat = TableExportFormat | "png";

export const exportFormats: TableExportFormat[] = [
  "csv",
  "xlsx",
  "json",
  "pdf",
] as const;
export const exportFormatPng: ExportFormat = "png" as const;
