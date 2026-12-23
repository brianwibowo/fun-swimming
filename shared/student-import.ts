export const importColumns = {
  name: "Nama Murid",
  birthDate: "Tanggal Lahir",
  gender: "Jenis Kelamin",
  guardian: "Nama Wali",
  phone: "WhatsApp Wali",
  program: "Jenis Kelas",
  groupName: "Kelompok",
  trainingDay: "Hari Latihan",
  coach: "Pelatih",
  membership: "Status Keanggotaan",
};
export const maxImportRows = 500;
export type ImportColumn = keyof typeof importColumns;
export type PreviewRow = {
  number: number;
  values: Partial<Record<ImportColumn, string>>;
  errors: string[];
  matchingNames: string[];
  token: string;
  imported?: boolean;
};
export type ImportPreview = {
  columns: ImportColumn[];
  ignored: string[];
  rows: PreviewRow[];
};
