const assert = require("node:assert/strict");

module.exports = async function enroll({
  page,
  step,
  fixture,
  navigate,
  press,
  observe,
}) {
  const dialog = page.getByRole("dialog");
  const button = (scope, name) =>
    scope.getByRole("button", { name, exact: true });
  const evidence = {};
  const discard = page.getByRole("dialog", { name: "Buang isian yang belum disimpan?" });
  const questions = dialog.locator("details").filter({ hasText: "Pertanyaan tambahan (opsional)" });

  await step("Buka pendaftaran anak dari Data Murid", async () => {
    await navigate("Data Murid");
    await press(button(page, "Daftarkan murid"));
    await dialog.getByLabel("Nama lengkap").waitFor();
    assert.equal(
      await button(dialog, "Anak").getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(await questions.evaluate((el) => el.open), false);
    await dialog.getByLabel("Nama lengkap").fill("Draf yang dibatalkan");
    await press(button(dialog, "Tutup"));
    await press(button(discard, "Buang isian"));
    await dialog.waitFor({ state: "hidden" });
    await press(button(page, "Daftarkan murid"));
    assert.equal(await dialog.getByLabel("Nama lengkap").inputValue(), "");
    evidence.registration = await dialog.evaluate((el) => ({
      contentHeightPx: el.scrollHeight,
      visibleHeightPx: el.clientHeight,
      firstScreenSubmitVisible:
        el.querySelector(".form-foot button").getBoundingClientRect().bottom <=
        el.getBoundingClientRect().bottom,
      optionalIntakeQuestions: el.querySelectorAll("form details section:not([hidden]) .field")
        .length,
    }));
    assert.equal(evidence.registration.firstScreenSubmitVisible, true,
      "Tombol daftarkan murid perlu tampak saat formulir baru dibuka");
  });

  await step("Kirim data WhatsApp dengan alamat kosong", async () => {
    await dialog.getByLabel("Nama lengkap").fill(fixture.childName);
    await dialog.getByLabel("Tempat lahir").fill("Bandung");
    await dialog.getByLabel("Tanggal lahir").fill("2017-04-12");
    await dialog.getByLabel("Nama orang tua / wali").fill(fixture.parentName);
    await dialog.getByLabel("WhatsApp orang tua / wali").fill(fixture.phone);
    await page.keyboard.press("Escape");
    await press(button(discard, "Lanjut mengisi"));
    await discard.waitFor({ state: "hidden" });
    await press(questions.locator("summary"));
    const speech = dialog.getByLabel("Apakah anak bisa bicara?");
    await speech.selectOption("Ya");
    await press(button(dialog, "Dewasa / Lansia"));
    await dialog.getByLabel("Apakah sudah konsultasi ke dokter?").selectOption("Tidak");
    await press(button(dialog, "Anak"));
    assert.equal(await speech.inputValue(), "Ya");
    assert.equal(await dialog.getByLabel("Nama orang tua / wali").inputValue(), fixture.parentName);
    await press(questions.locator("summary"));
    assert.equal(await questions.evaluate((el) => el.open), false);
    await press(button(dialog, "Daftarkan murid"));
    const invalid = await dialog
      .getByLabel("Alamat", { exact: true })
      .evaluate((el) => ({
        missing: el.validity.valueMissing,
        focused: el === document.activeElement,
        hasMessage: !!el.validationMessage,
      }));
    assert.deepEqual(invalid, {
      missing: true,
      focused: true,
      hasMessage: true,
    });
    assert.equal(
      await dialog.getByLabel("Nama lengkap").inputValue(),
      fixture.childName,
    );
    assert.equal(
      await dialog.getByLabel("WhatsApp orang tua / wali").inputValue(),
      fixture.phone,
    );
  });

  await step(
    "Lengkapi alamat lalu buka profil yang baru tersimpan",
    async () => {
      await dialog
        .getByLabel("Alamat", { exact: true })
        .fill("Jalan Merpati 12");
      await press(button(dialog, "Daftarkan murid"));
      await dialog
        .getByRole("heading", { name: fixture.childName, exact: true })
        .waitFor();
      await button(dialog, "Tambah paket").waitFor();
      await press(dialog.getByText("Data pendaftaran dan jawaban WhatsApp", { exact: true }));
      assert.equal(await dialog.locator("dt", { hasText: "Apakah anak bisa bicara?" })
        .locator("+ dd").innerText(), "Ya");
      await press(dialog.getByText("Data pendaftaran dan jawaban WhatsApp", { exact: true }));
    },
  );

  await step("Buat akses siswa langsung dari profil terdaftar", async () => {
    await press(button(dialog, "Buat akses siswa"));
    await dialog.getByRole("heading", { name: "Akses siswa · " + fixture.childName }).waitFor();
    assert.equal(await dialog.getByRole("combobox").count(), 0);
    assert.equal(await dialog.getByLabel("Nama lengkap").inputValue(), fixture.parentName);
    await dialog.getByLabel("Email", { exact: true }).fill(fixture.studentEmail);
    await dialog.getByLabel("Kata sandi awal", { exact: true }).fill(fixture.password);
    await press(button(dialog, "Buat akses siswa"));
    await dialog.getByText(fixture.studentEmail + " · Aktif", { exact: true }).waitFor();
  });
  await step("Periksa akses keluarga saat profil dibuka lagi", async () => {
    await press(button(dialog, "Tutup"));
    await page.getByPlaceholder("Cari nama, wali, atau WhatsApp").fill(fixture.childName);
    const student = page.getByRole("row").filter({ hasText: fixture.childName });
    await press(student.getByRole("button").first());
    await dialog.getByText(fixture.studentEmail + " · Aktif", { exact: true }).waitFor();
    assert.equal(await button(dialog, "Buat akses siswa").count(), 0);
  });

  await step("Aktifkan paket Grup Anak untuk murid tersebut", async () => {
    await press(button(dialog, "Tambah paket"));
    await dialog.getByText(fixture.childName, { exact: true }).waitFor();
    await dialog
      .getByLabel("Paket dari katalog")
      .selectOption({ label: "Kelas Grup Anak" });
    assert.equal(
      await dialog.getByLabel("Tagihan murid ini (Rp)").inputValue(),
      "200.000",
    );
    if (fixture.lessonDate)
      await dialog.getByLabel("Tanggal mulai").fill(fixture.lessonDate);
    await press(button(dialog, "Aktifkan paket"));
    await dialog.getByText("Kelas Grup Anak", { exact: true }).waitFor();
    await dialog.getByText(/4\/4 sesi/).waitFor();
  });

  await step("Catat cicilan dan periksa sisa tagihan murid", async () => {
    await press(button(dialog, "Catat pembayaran"));
    await dialog.getByText(fixture.childName, { exact: true }).waitFor();
    await dialog.getByLabel("Nominal diterima (Rp)").fill("50000");
    await press(button(dialog, "Simpan pembayaran"));
    await button(dialog, "Koreksi").waitFor();
    await dialog.getByText(/Sisa tagihan\s*Rp\s*150\.000/).waitFor();
    await press(button(dialog, "Kembali ke profil murid"));
    await dialog
      .getByRole("heading", { name: fixture.childName, exact: true })
      .waitFor();
  });

  await step("Tambahkan murid ke pertemuan yang tersedia", async () => {
    await press(button(dialog, "Jadwalkan sesi"));
    const sessions = dialog.getByLabel("Sesi yang tersedia");
    const choice = sessions
      .locator("option")
      .filter({ hasText: fixture.groupName });
    await choice.waitFor({ state: "attached" });
    assert.equal(await choice.count(), 1);
    evidence.eligibleSessionOptions = await sessions.locator("option").count();
    await sessions.selectOption({ label: (await choice.textContent()).trim() });
    await press(button(dialog, "Tambahkan ke sesi"));
    await dialog
      .getByRole("heading", { name: fixture.groupName, exact: true })
      .waitFor();
    await button(dialog, fixture.childName).waitFor();
    await dialog
      .getByText(/sisa 4 sesi/)
      .first()
      .waitFor();
    await press(button(dialog, "Tutup"));
    await page
      .getByPlaceholder("Cari nama, wali, atau WhatsApp")
      .fill(fixture.childName);
    const matches = page
      .getByRole("row")
      .filter({ hasText: fixture.childName });
    await matches.first().waitFor();
    assert.equal(
      await matches.count(),
      1,
      "Pemulihan formulir harus menghasilkan satu profil murid",
    );
  });

  return evidence;
};
