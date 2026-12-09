/**
 * One CSV writer for every export. Excel only reads Arabic correctly when the
 * file starts with a BOM, and a cell that begins with = + - @ (or a tab or a
 * carriage return before one) would be run as a formula, so both are handled here once instead of in each route.
 */
export function csvCell(value: string | number | null | undefined): string {
  const text = value === null || value === undefined ? '' : String(value);
  const safe = (/^[=+\-@]/.test(text) && Number.isNaN(Number(text))) || /^[\t\r]/.test(text) ? `'${text}` : text;
  return /[",\n\r]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
}

export function csvResponse(filename: string, header: string[], rows: (string | number | null | undefined)[][]): Response {
  const lines = [header.join(','), ...rows.map((row) => row.map(csvCell).join(','))];
  const stamp = new Date().toISOString().slice(0, 10);
  return new Response('\uFEFF' + lines.join('\r\n') + '\r\n', {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${filename}-${stamp}.csv"`,
    },
  });
}
