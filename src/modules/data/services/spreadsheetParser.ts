import Papa from 'papaparse';
import { readSheet } from 'read-excel-file/universal';
import type { Result } from '../../../shared/types/types';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 20_000;

export type RawCell = string | number | boolean | Date | null | undefined;
export type RawRow = RawCell[];

export function isRowEmpty(row: RawRow): boolean {
  return row.every((cell) => {
    if (cell === null || cell === undefined) return true;
    if (typeof cell === 'string') return cell.trim().length === 0;
    return false;
  });
}

export function cellToTrimmedString(cell: RawCell): string {
  if (cell === null || cell === undefined) return '';
  if (cell instanceof Date) return '';
  return String(cell).trim();
}

export function parseCsvString(csvText: string): Result<RawRow[]> {
  const withoutBom = csvText.replace(/^\uFEFF/, '');
  if (withoutBom.trim().length === 0) {
    return {
      ok: false,
      errors: [{ field: 'file', message: 'The CSV file is empty.' }],
    };
  }

  const parsed = Papa.parse<string[]>(withoutBom, {
    header: false,
    skipEmptyLines: false,
  });

  const fatalError = parsed.errors.find(
    (err) => err.type === 'Quotes' || err.type === 'FieldMismatch',
  );
  if (fatalError) {
    const rowInfo =
      typeof fatalError.row === 'number' ? ` at row ${fatalError.row + 1}` : '';
    return {
      ok: false,
      errors: [
        {
          field: 'file',
          message: `Malformed CSV${rowInfo}: ${fatalError.message}`,
        },
      ],
    };
  }

  return checkRowCountLimit(parsed.data);
}

export async function parseXlsxInput(
  input: Blob | ArrayBuffer | ArrayBufferView,
): Promise<Result<RawRow[]>> {
  try {
    // readSheet reads the first sheet by default
    const rows = await readSheet(input);
    if (rows.length === 0) {
      return {
        ok: false,
        errors: [{ field: 'file', message: 'The Excel file is empty.' }],
      };
    }
    return checkRowCountLimit(rows);
  } catch (err) {
    const message =
      err instanceof Error ? err.message : 'Unable to read Excel (.xlsx) file.';
    return {
      ok: false,
      errors: [
        {
          field: 'file',
          message: `Invalid Excel file: ${message}`,
        },
      ],
    };
  }
}

function checkRowCountLimit(rows: RawRow[]): Result<RawRow[]> {
  if (rows.length === 0) {
    return {
      ok: false,
      errors: [{ field: 'file', message: 'Spreadsheet contains no rows.' }],
    };
  }
  const nonEmptyDataRows = rows.slice(1).filter((r) => !isRowEmpty(r));
  if (nonEmptyDataRows.length > MAX_IMPORT_ROWS) {
    return {
      ok: false,
      errors: [
        {
          field: 'file',
          message: `File has ${nonEmptyDataRows.length} data rows, exceeding the maximum limit of ${MAX_IMPORT_ROWS} rows.`,
        },
      ],
    };
  }
  return { ok: true, value: rows };
}

export async function parseSpreadsheetFile(file: File): Promise<Result<RawRow[]>> {
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return {
      ok: false,
      errors: [
        {
          field: 'file',
          message: `File size exceeds the 5 MB maximum limit.`,
        },
      ],
    };
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith('.csv')) {
    const text = await file.text();
    return parseCsvString(text);
  }
  if (lowerName.endsWith('.xlsx')) {
    return parseXlsxInput(file);
  }

  return {
    ok: false,
    errors: [
      {
        field: 'file',
        message: 'Unsupported file type. Please upload a .csv or .xlsx file.',
      },
    ],
  };
}
