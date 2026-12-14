// Builds a FAKE workbook in the old tracker's layout, for tests and demos.
// All numbers here are invented sample data.

const SHEETS = {
  'Chest Back Abs': ['Converging Chest Press\n(Chest)', 'Seated Rows\n(Back)', 'Pec Dec\n(Chest)', 'Cable Crunch\n(Abs)', 'Mystery Move\n(Core)'],
  'Shoulders Arms Forearms': ['Lateral Raises\n(Side delts)', 'Hammer Curls\n(Biceps)', 'Tricep Cable Extensions\n(Triceps)', 'Wrist Curls\n(Forearms)'],
  Legs: ['Leg Press\n(Quads)', 'Leg Curls\n(Hamstrings)', 'Calf Raises\n(Calves)', 'Seated Calf Raise\n(Calves)']
};
const DATES = {
  'Chest Back Abs': ['2025-01-06', '2025-01-14', '2025-02-03', '2025-02-11'],
  'Shoulders Arms Forearms': ['2025-01-08', '2025-02-05'],
  Legs: ['2025-01-07', '2025-02-04']
};

const serial = iso => {
  const [y, m, d] = iso.split('-').map(Number);
  return Date.UTC(y, m - 1, d) / 86400000 + 25569;
};

export function buildSampleWorkbook(XLSX) {
  const wb = XLSX.utils.book_new();
  for (const [name, headers] of Object.entries(SHEETS)) {
    const width = 1 + headers.length * 9;
    const blank = () => Array(width).fill(null);
    const aoa = [blank(), blank(), blank()];
    aoa[0][0] = `${name} (sample)`;
    aoa[2][0] = 'Date';
    headers.forEach((h, i) => { aoa[2][1 + i * 9] = h; });
    const sub = blank(); sub[0] = 'Warmup / W / R';
    aoa.push(sub);                                   // section-ish row: no date
    const label = blank(); label[0] = 'Week 1'; aoa.push(label); // legacy text label row
    DATES[name].forEach((iso, k) => {
      const row = blank(); row[0] = serial(iso);
      headers.forEach((_, i) => {
        const c0 = 1 + i * 9; const base = 20 + i * 5 + k * 2.5;
        row[c0] = base / 2;
        row[c0 + 1] = base; row[c0 + 2] = 10;
        row[c0 + 3] = base; row[c0 + 4] = 9;
        row[c0 + 5] = base; row[c0 + 6] = 8;
        row[c0 + 7] = null; row[c0 + 8] = base * 27; // misaligned old volume, must be ignored
      });
      aoa.push(row);
    });
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws['!merges'] = headers.map((_, i) => ({ s: { r: 2, c: 1 + i * 9 }, e: { r: 2, c: 9 + i * 9 } }));
    // Junk cells in the first dated row (row index 5): '.', weight without reps, and a formula error.
    if (name === 'Chest Back Abs') {
      ws[XLSX.utils.encode_cell({ r: 5, c: 3 })] = { t: 's', v: '.' };
      ws[XLSX.utils.encode_cell({ r: 5, c: 15 })] = { t: 'e', v: 15, w: '#VALUE!' };
      delete ws[XLSX.utils.encode_cell({ r: 5, c: 13 })];
      ws[XLSX.utils.encode_cell({ r: 6, c: 2 })] = { t: 's', v: 'n/a' };
    }
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  return wb;
}
