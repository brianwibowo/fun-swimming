const assert = require("node:assert/strict");

function panel(page, heading) {
  return page.locator("section").filter({
    has: page.getByRole("heading", { name: heading, exact: true }),
  });
}

async function checkSaveFeedback(feedback) {
  // waitFor and IntersectionObserver both leave the user's scroll position alone.
  await feedback.waitFor();
  const visibleRatio = await feedback.evaluate(
    (element) =>
      new Promise((resolve) => {
        const observer = new IntersectionObserver(([entry]) => {
          observer.disconnect();
          resolve(entry.intersectionRatio);
        });
        observer.observe(element);
      }),
  );
  assert.ok(
    visibleRatio >= 0.5,
    "Konfirmasi simpan harus terlihat di dekat tombol",
  );
}

async function family({ page, step, fixture, press, observe }) {
  const nextSession = panel(page, "Jadwal dan kehadiran");
  const activePass = panel(page, "Paket aktif");
  const checkIn = nextSession.getByRole("button", {
    name: "Absen sesi ini",
    exact: true,
  });
  await step("Siswa mengenali kelas dan saldo sebelum absen", async () => {
    await nextSession.getByText(fixture.childName, { exact: true }).waitFor();
    await nextSession.getByText(fixture.groupName, { exact: true }).waitFor();
    await activePass.getByText(/^4 sesi tersisa\b/).waitFor();
    await checkIn.waitFor();
  });
  await step(
    "Siswa melakukan check-in dan melihat pemakaian satu sesi",
    async () => {
      await press(checkIn);
      await nextSession
        .getByText("Absensi tercatat", { exact: true })
        .waitFor();
      await activePass.getByText(/^3 sesi tersisa\b/).waitFor();
      assert.equal(
        await checkIn.count(),
        0,
        "Satu-satunya pertemuan sudah diabsen",
      );
    },
  );
  await step(
    "Siswa memuat ulang untuk memastikan saldo dan status tersimpan",
    async () => {
      await page.reload();
      await activePass.getByText(/^3 sesi tersisa\b/).waitFor();
      assert.equal(await checkIn.count(), 0);
      await nextSession
        .getByText("Absensi tercatat", { exact: true })
        .waitFor();
      await nextSession.getByText(fixture.groupName, { exact: true }).waitFor();
      await press(
        page.getByRole("button", { name: "Riwayat & progres", exact: true }),
      );
      const history = panel(page, "Riwayat kehadiran · " + fixture.childName);
      await history.getByRole("cell", { name: "Hadir", exact: true }).waitFor();
      assert.equal(
        await history.getByRole("cell", { name: "Hadir", exact: true }).count(),
        1,
      );
      await press(page.getByRole("button", { name: "Ringkasan", exact: true }));
    },
  );
}

async function coach({ page, step, fixture, press }) {
  const detail = panel(page, fixture.groupName);
  const presence = detail.getByRole("combobox", {
    name: "Kehadiran " + fixture.childName,
    exact: true,
  });
  const report = detail.getByRole("button", {
    name: "Laporan latihan",
    exact: true,
  });
  const attendance = detail.getByRole("button", {
    name: "Kehadiran",
    exact: true,
  });
  const student = detail
    .locator("label")
    .filter({
      has: page.getByText("Murid", { exact: true }),
    })
    .getByRole("combobox");
  const result = detail.getByLabel("Hasil latihan (Result)");
  const exerciseField = detail.getByLabel("Latihan (Exercise)");
  const targetField = detail.getByLabel("Target pertemuan berikutnya");
  const skills = [
    ["Adaptasi air dan pernapasan", "78"],
    ["Mengapung dan meluncur", "0"],
    ["Koordinasi gerak dasar", "42"],
  ];
  const exercise = "Meluncur dengan papan";
  const target = "Meluncur tanpa papan";
  await step(
    "Pelatih menemukan kelas hari ini dan melihat absensi siswa",
    async () => {
      const today = panel(page, "Sesi hari ini");
      await press(
        today.getByRole("button").filter({ hasText: fixture.groupName }),
      );
      await presence.waitFor();
      assert.equal(
        await presence.locator("option:checked").innerText(),
        "Hadir",
      );
    },
  );
  await step(
    "Pelatih mencatat hasil dan target dari pertemuan yang sama",
    async () => {
      await press(report);
      await student.waitFor();
      if (
        (await student.locator("option:checked").innerText()) !==
        fixture.childName
      ) {
        await student.selectOption({ label: fixture.childName });
      }
      await detail
        .getByText("Kehadiran murid · Hadir", { exact: true })
        .waitFor();
      await exerciseField.fill(exercise);
      await result.fill(fixture.reportText);
      await targetField.fill(target);
      await press(
        detail.getByText("Penilaian keterampilan (%)", { exact: true }),
      );
      for (const [skill, value] of skills)
        await detail.getByLabel(skill, { exact: true }).fill(value);
      await detail
        .getByText("Perubahan belum disimpan.", { exact: true })
        .waitFor();
    },
  );
  await step(
    "Pelatih mengecek daftar hadir lalu kembali ke draf laporan",
    async () => {
      await press(attendance);
      assert.equal(await presence.inputValue(), "present");
      await press(report);
      assert.equal(await result.inputValue(), fixture.reportText);
      assert.equal(await exerciseField.inputValue(), exercise);
      assert.equal(await targetField.inputValue(), target);
    },
  );
  const peer = (await student.locator("option").allTextContents()).find(
    (name) => name !== fixture.childName,
  );
  if (peer) {
    await step(
      "Pelatih berpindah murid dan memeriksa draf sebelum menyimpan",
      async () => {
        await student.selectOption({ label: peer });
        if (
          (await student.locator("option:checked").innerText()) === peer &&
          (await result.isVisible())
        ) {
          assert.notEqual(
            await result.inputValue(),
            fixture.reportText,
            "Draf murid pertama terbawa ke murid kedua",
          );
        }
        // Saving the peer must leave this student's draft in memory.
        await press(
          detail.getByRole("button", { name: "Simpan laporan", exact: true }),
        );
        await detail.getByText("Laporan tersimpan.", { exact: true }).waitFor();
        await student.selectOption({ label: fixture.childName });
        for (const [field, value] of [
          [exerciseField, exercise],
          [result, fixture.reportText],
          [targetField, target],
          ...skills.map(([name, value]) => [
            detail.getByLabel(name, { exact: true }),
            value,
          ]),
        ]) {
          assert.equal(await field.inputValue(), value);
        }
      },
    );
  }
  await step(
    "Pelatih menyimpan evaluasi siswa dan mendapat konfirmasi",
    async () => {
      await press(
        detail.getByRole("button", { name: "Simpan laporan", exact: true }),
      );
      const feedback = page
        .getByRole("status")
        .filter({ hasText: "Laporan tersimpan." });
      await checkSaveFeedback(feedback);
      await page.reload();
      assert.equal(
        await student.locator("option:checked").innerText(),
        fixture.childName,
      );
      assert.equal(await result.inputValue(), fixture.reportText);
    },
  );
}

async function review({ page, step, fixture, press }) {
  await step(
    "Keluarga memeriksa saldo setelah laporan pelatih tersimpan",
    async () => {
      await panel(page, "Paket aktif")
        .getByText(/^3 sesi tersisa\b/)
        .waitFor();
    },
  );
  await step(
    "Keluarga membaca hasil dan target yang ditulis pelatih",
    async () => {
      await press(
        page.getByRole("button", { name: "Riwayat & progres", exact: true }),
      );
      const reports = panel(page, "Laporan per pertemuan");
      await reports.getByText(fixture.childName, { exact: true }).waitFor();
      const entry = reports
        .getByRole("article")
        .filter({ hasText: fixture.reportText });
      await entry
        .getByText("Hasil · " + fixture.reportText, { exact: true })
        .waitFor();
      await entry
        .getByText("Latihan · Meluncur dengan papan", { exact: true })
        .waitFor();
      await entry
        .getByText("Target berikutnya · Meluncur tanpa papan", { exact: true })
        .waitFor();
      assert.equal(await reports.getByRole("article").count(), 1);
      await page
        .getByRole("button", { name: "Ekspor progres PDF", exact: true })
        .waitFor();
    },
  );
}

module.exports = { family, coach, review };
