const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");

async function checkStudentImport(page, base, db) {
  const dialog = page.getByRole("dialog");
  const upload = dialog.locator('input[type="file"]');
  const endpoint = base + "/api/student-import";
  const importRows = async (data) => {
    const response = await page.request.post(endpoint, { data });
    assert.ok(response.ok(), await response.text());
    return response.json();
  };
  await page.getByRole("button", { name: "Import Data", exact: true }).click();
  const [template] = await Promise.all([
    page.waitForEvent("download"),
    dialog.getByRole("button", { name: "Unduh template CSV" }).click(),
  ]);
  assert.equal(template.suggestedFilename(), "template-murid.csv");
  const input = (text) =>
    upload.setInputFiles({
      name: "murid.csv",
      mimeType: "text/csv",
      buffer: Buffer.from(text),
    });
  await input("Tanggal Lahir;Nama Wali\r\n20/12/2007;Dian");
  await dialog.getByText(/Kolom Nama Murid wajib ada/).waitFor();
  const initial = await db.student.count();
  await input(
    [
      "Nama Murid;Tanggal Lahir;Jenis Kelamin;Nama Wali;WhatsApp Wali;Jenis Kelas;Kelompok;Hari Latihan;Pelatih;Status Keanggotaan",
      '"Tari, Salma";23/11/2018;P;Putri;081234567899;Privat Gold;Sore;Selasa;Pelatih Mawar;Aktif',
      "Profil Terbatas;;;;;;;;;",
      "Alya Putri;;;;;;;;;",
      "Murid Baru;;;;;;;;;",
      "murid   BARU;;;;;;;;;",
      "Tanggal Invalid;31/02/2018;;;;;;;;",
      ";05/01/2011;;;;;;;;",
      "Nomor Invalid;;;;salah;;;;;",
    ].join("\r\n"),
  );
  await dialog
    .getByText("2 siap diimpor · 3 tidak valid · 3 perlu ditinjau")
    .waitFor();
  assert.equal(
    await db.student.count(),
    initial,
    "Preview tidak boleh menulis data",
  );
  await dialog.getByLabel("Murid berbeda di baris 5").check();
  await dialog.getByRole("button", { name: "Impor 3 murid" }).click();
  await dialog.getByText("3 berhasil · 3 gagal · 2 perlu ditinjau").waitFor();
  await dialog.getByRole("button", { name: "Selesai" }).click();
  assert.equal(await db.student.count(), initial + 3);
  const student = await db.student.findFirstOrThrow({
    where: { name: "Tari, Salma" },
    include: { contact: true, importInfo: true, passes: true, bookings: true },
  });
  assert.equal(student.gender, "Perempuan");
  assert.equal(student.birthDate, "2018-11-23");
  assert.equal(student.contact.phone, "6281234567899");
  assert.equal(student.importInfo.coach, "Pelatih Mawar");
  assert.equal(student.importInfo.trainingDay, "Selasa");
  assert.equal(student.passes.length + student.bookings.length, 0);
  await page
    .getByRole("button", { name: /Profil Terbatas/ })
    .first()
    .click();
  await dialog.getByText("Profil belum lengkap").waitFor();
  await dialog.getByRole("button", { name: "Tutup", exact: true }).click();

  const sheet = [["Nama Murid"], ["Uji Serentak"]];
  const { rows } = await importRows({ sheet });
  const request = {
    sheet,
    confirm: { requestKey: randomUUID(), tokens: [rows[0].token] },
  };
  const results = await Promise.all([importRows(request), importRows(request)]);
  for (const result of results) assert.equal(result.rows[0].imported, true);
  const stale = await importRows({
    sheet,
    confirm: { ...request.confirm, requestKey: randomUUID() },
  });
  assert.ok(stale.rows[0].matchingNames.length);
  assert.equal(await db.student.count({ where: { name: "Uji Serentak" } }), 1);
}
module.exports = { checkStudentImport };
