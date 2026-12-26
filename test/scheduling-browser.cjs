const assert = require("node:assert/strict");
const { dayInJakarta } = require("../dist/shared/workflow.js");
const { withBrowserApp } = require("./browser-environment.cjs");

const day = (delta) => dayInJakarta(new Date(Date.now() + delta * 86400000));
const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });

// A historical trial with two assignments simulates a legacy overbooking.
// Repair it through the admin UI without modifying the invoice or session count.
withBrowserApp({}, async ({ browser, base, db }) => {
  const name = "Lintang Sesi";
  const child = await db.student.create({
    data: { name, kind: "child", answers: {} },
  });
  const coach = await db.coach.create({ data: { name: "Pelatih Melati" } });
  const program = "Grup Anak";
  const issue = (credits, remaining) =>
    db.pass.create({
      data: {
        studentId: child.id,
        program,
        name: program + " " + credits,
        credits,
        remaining,
        price: 200000,
        start: day(-2),
        end: day(30),
      },
    });
  const trial = await issue(1, 0);
  const usable = await issue(4, 4);
  const create = (date, time, groupName, pass, instructor) =>
    db.lesson.create({
      data: {
        program,
        date,
        time,
        groupName,
        capacity: 3,
        duration: 60,
        coach: instructor?.name || "Pengajar",
        coachId: instructor?.id,
        ...(pass && {
          bookings: { create: { studentId: child.id, passId: pass.id } },
        }),
      },
      include: { bookings: true },
    });
  const old = await create(day(-1), "13:00", "Kelas lama", trial);
  const future = await create(day(1), "13:00", "Tugas Melati", usable, coach);
  const clash = await create(day(1), "13:30", "Kelas bentrok");
  const adjacent = await create(day(1), "14:00", "Kelas lanjutan");
  const past = await create(day(-1), "10:00", "Kelas kemarin");
  const p = await browser.newPage({
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
  });
  p.setDefaultTimeout(9000);
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  const d = p.getByRole("dialog");
  const navigate = async (hash) => {
    await p.goto(base + "/#" + hash);
    await p.reload();
    await p.locator(".content h1").first().waitFor();
  };
  async function openLesson(lesson) {
    await navigate("attendance");
    await button(p, "Input Kehadiran").click();
    await d.getByLabel("Pilih sesi latihan").selectOption(String(lesson.id));
    await button(d, "Buka daftar hadir").click();
    await button(d, name).waitFor();
  }
  async function profile() {
    await navigate("students");
    await p.getByPlaceholder("Cari nama, wali, atau WhatsApp").fill(name);
    await p
      .getByRole("row")
      .filter({ hasText: name })
      .getByRole("button")
      .first()
      .click();
    await button(d, "Cetak progres").waitFor();
  }
  async function attend(status) {
    await d
      .getByLabel("Kehadiran " + name, { exact: true })
      .selectOption(status);
    const [saved] = await Promise.all([
      p.waitForResponse(base + "/api/lessons/" + old.id + "/attendance"),
      button(d, "Simpan kehadiran").click(),
    ]);
    assert.equal(saved.status(), 200, await saved.text());
    await d.getByText("Kehadiran tersimpan.", { exact: true }).waitFor();
  }
  await p.goto(base);
  await p.getByLabel("Email", { exact: true }).fill("admin@funswim.test");
  await p.locator("input[type=password]").fill("secret123");
  await button(p, "Masuk ke dashboard").click();
  await p.locator(".content h1").first().waitFor();
  await openLesson(old);
  await d.getByText("Ganti paket peserta", { exact: true }).click();
  await d.getByLabel("Paket pengganti").selectOption(String(usable.id));
  await button(d, "Simpan penggantian paket").click();
  await d.getByText(/Paket peserta diganti/).waitFor();
  const booking = () =>
    db.booking.findUniqueOrThrow({
      where: { id: old.bookings[0].id },
      include: { pass: true },
    });
  assert.equal((await booking()).passId, usable.id);
  assert.equal((await booking()).pass.remaining, 4);
  await attend("present");
  assert.equal((await booking()).pass.remaining, 3);
  await button(d, "Laporan latihan").click();
  await d.getByLabel("Exercise", { exact: true }).fill("Gaya bebas");
  const result = "Mampu berenang 25 meter.";
  await d.getByLabel("Result", { exact: true }).fill(result);
  await button(d, "Simpan & publikasikan").click();
  await d.getByText("Laporan dipublikasikan.", { exact: true }).waitFor();
  await profile();
  await d.locator(".progress-print").getByText(result).waitFor();
  await openLesson(old);
  await attend("excused");
  assert.equal((await booking()).pass.remaining, 4);
  await profile();
  await p.emulateMedia({ media: "print" });
  await d
    .locator(".progress-print")
    .getByText("Belum ada evaluasi sesi.")
    .waitFor();
  assert.ok(!(await d.locator(".progress-print").innerText()).includes(result));
  await p.emulateMedia({ media: "screen" });
  console.log(
    "OK · Ganti paket tanpa debit, hadir, koreksi, dan cetak progres",
  );

  await button(d, "Jadwalkan sesi").click();
  const choices = d.getByLabel("Sesi yang tersedia");
  await choices.waitFor();
  const offered = (select, lesson) =>
    select.locator('option[value="' + lesson.id + '"]').count();
  assert.equal(await offered(choices, clash), 0);
  assert.equal(await offered(choices, adjacent), 1);
  await openLesson(future);
  await d.getByText("Pindahkan peserta ke pertemuan lain").click();
  const targets = d.getByLabel("Pertemuan pengganti");
  assert.equal(await offered(targets, past), 0);
  assert.equal(await offered(targets, adjacent), 1);
  await targets.selectOption(String(adjacent.id));
  await button(d, "Simpan pemindahan").click();
  await d.getByText("Peserta dipindahkan ke pertemuan pengganti.").waitFor();
  assert.equal(
    await db.booking.count({
      where: {
        lessonId: adjacent.id,
        studentId: child.id,
        status: "scheduled",
      },
    }),
    1,
  );
  console.log(
    "OK · Jadwal bentrok dan sesi usai disaring, pemindahan valid tersimpan",
  );

  await navigate("coaches");
  await button(p, coach.name).click();
  await d.getByLabel("Pelatih aktif").uncheck();
  await button(d, "Simpan pelatih").click();
  await d.getByText(/Pelatih masih bertugas/).waitFor();
  assert.equal(
    (await db.coach.findUniqueOrThrow({ where: { id: coach.id } })).active,
    true,
  );
  assert.deepEqual(errors, []);
  console.log("OK · Penugasan mendatang terlindungi");
});
