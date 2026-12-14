import * as XLSX from 'xlsx';
import { buildSampleWorkbook } from './sample-workbook.mjs';
const out = process.argv[2] ?? 'sample-tracker.xlsx';
XLSX.writeFile(buildSampleWorkbook(XLSX), out);
console.log('wrote', out);
