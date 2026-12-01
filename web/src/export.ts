export function exportCsv(
  name: string,
  headers: string[],
  rows: (string | number)[][],
) {
  const field = (value: string | number) => {
    const text = String(value);
    return (
      '"' +
      (/^[\s]*[=+@-]/.test(text) ? "'" : "") +
      text.replaceAll('"', '""') +
      '"'
    );
  };
  const csv = [headers, ...rows]
    .map((row) => row.map(field).join(","))
    .join("\r\n");
  const url = URL.createObjectURL(
    new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }),
  );
  const a = document.createElement("a");
  a.download = name + ".csv";
  a.href = url;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
