// Date formatting helpers — Italian dd/mm/yyyy convention.
// Inputs may be 'YYYY-MM-DD', ISO datetime, or Date objects.

export function formatDate(input) {
  if (!input) return "";
  // Plain YYYY-MM-DD (most common from <input type="date"> and our API)
  if (typeof input === "string" && /^\d{4}-\d{2}-\d{2}/.test(input)) {
    const [y, m, d] = input.slice(0, 10).split("-");
    return `${d}/${m}/${y}`;
  }
  try {
    const d = input instanceof Date ? input : new Date(input);
    if (Number.isNaN(d.getTime())) return String(input);
    const dd = String(d.getDate()).padStart(2, "0");
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}/${d.getFullYear()}`;
  } catch {
    return String(input);
  }
}

export function formatDateRange(start, end) {
  if (!start && !end) return "";
  if (!end) return formatDate(start);
  if (!start) return formatDate(end);
  return `${formatDate(start)} → ${formatDate(end)}`;
}
