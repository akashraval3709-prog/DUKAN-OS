export function downloadCsv(filename, headers, rows) {
  const escapeCell = (val) => {
    let str = String(val ?? '');
    // Neutralize Excel/Sheets CSV formula injection (=, +, @, tab, CR, or negative non-number strings)
    if (/^[=+\t\r@]/.test(str) || (/^-/.test(str) && Number.isNaN(Number(str)))) {
      str = `'${str}`;
    }
    if (str.includes(',') || str.includes('"') || str.includes('\n')) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [
    headers.map(escapeCell).join(','),
    ...rows.map((row) => row.map(escapeCell).join(',')),
  ];

  // UTF-8 BOM so Excel opens Gujarati text properly
  const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}
