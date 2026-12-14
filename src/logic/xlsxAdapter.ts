import type { CellValue, Merge, RawSheet } from './xlsxImport';

type XLSXLib = typeof import('xlsx');
type WorkBook = import('xlsx').WorkBook;

/** Convert a SheetJS workbook to plain grids. Error cells become null; nothing is evaluated. */
export function readWorkbook(X: XLSXLib, wb: WorkBook): RawSheet[] {
  return wb.SheetNames.map(name => {
    const ws = wb.Sheets[name];
    const ref = ws['!ref'];
    const rows: CellValue[][] = [];
    if (ref) {
      const range = X.utils.decode_range(ref);
      for (let r = 0; r <= range.e.r; r++) {
        const row: CellValue[] = [];
        for (let c = 0; c <= range.e.c; c++) {
          const cell = ws[X.utils.encode_cell({ r, c })] as { t: string; v: unknown } | undefined;
          if (!cell || cell.t === 'e' || cell.t === 'z') { row.push(null); continue; }
          const v = cell.v;
          row.push(v instanceof Date || typeof v === 'number' || typeof v === 'string' || typeof v === 'boolean' ? v : null);
        }
        rows.push(row);
      }
    }
    const merges: Merge[] = ((ws['!merges'] ?? []) as Merge[]).map(m => ({ s: { ...m.s }, e: { ...m.e } }));
    return { name, rows, merges };
  });
}
