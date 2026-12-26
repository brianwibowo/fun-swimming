const assert = require("node:assert/strict");
const { withBrowserApp } = require("./browser-environment.cjs");
const { dayInJakarta } = require("../dist/shared/workflow.js");

const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });
const field = (page, name) => page.getByLabel(name, { exact: true });

withBrowserApp({}, async ({ browser, base, db }) => {
  const now = new Date();
  const day = (offset) =>
    dayInJakarta(new Date(now.getTime() + offset * 86400000));
  const coach = await db.coach.findFirstOrThrow({
    where: { accounts: { some: { email: "pelatih@funswim.test" } } },
  });
  const pass = await db.pass.findFirstOrThrow({
    where: {
      student: { name: "Raka Pratama" },
      access: "active",
      remaining: { gte: 2 },
      bookings: { some: { status: "scheduled", lesson: { date: day(1) } } },
    },
    include: { student: true },
  });
  const { student, studentId, program } = pass;
  const session = await db.lesson.create({
    data: {
      program,
      coachId: coach.id,
      coach: coach.name,
      groupName: "Privat Raka Siang",
      date: day(0),
      time: new Date(now.getTime() + 7 * 3600000).toISOString().slice(11, 16),
      duration: 60,
      capacity: 1,
      bookings: {
        create: {
          studentId,
          passId: pass.id,
          confirmBy: new Date(now.getTime() + 3600000),
        },
      },
    },
    include: { bookings: true },
  });
  const bookingId = session.bookings[0].id;
  const future = await db.pass.create({
    data: {
      studentId,
      program,
      name: "Paket bulan depan",
      credits: 4,
      remaining: 4,
      start: day(3),
      end: day(37),
      price: 400000,
    },
  });
  const errors = [];
  async function login(role) {
    const context = await browser.newContext({
      viewport: { width: 375, height: 812 },
      isMobile: true,
      hasTouch: true,
      locale: "id-ID",
      timezoneId: "Asia/Jakarta",
    });
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    page.setDefaultTimeout(10000);
    await page.goto(base);
    await field(page, "Email").fill(role + "@funswim.test");
    await page.locator('input[type="password"]').fill("secret123");
    await button(page, "Masuk ke dashboard").tap();
    await page.locator(".content .panel").first().waitFor();
    return page;
  }

  const instructor = await login("pelatih");
  await instructor
    .locator(".lesson-row")
    .filter({ hasText: session.groupName })
    .tap();
  const attendance = field(instructor, "Kehadiran " + student.name);
  assert.equal(await attendance.inputValue(), "scheduled");
  const family = await login("siswa");
  const profile = field(family, "Profil siswa");
  const reminders = async () => {
    const response = await family.request.get(base + "/api/reminders");
    assert.ok(response.ok());
    return response.json();
  };
  const reportNotice = async () =>
    (await reminders()).find(
      (r) => r.kind === "published" && r.bookingId === bookingId,
    );
  async function follow(title, group) {
    await button(family, "Pusat pengingat").tap();
    const center = family.getByRole("dialog");
    await center
      .locator(".reminder-entry")
      .filter({ hasText: title + " · " + student.name })
      .filter({ hasText: group })
      .tap();
    await center.waitFor({ state: "hidden" });
  }
  assert.notEqual(await profile.inputValue(), String(studentId));
  await follow("Jadwal latihan tersedia", session.groupName);
  assert.equal(await profile.inputValue(), String(studentId));
  const checkIn = button(family, "Absen sesi ini");
  await checkIn.waitFor();
  await follow("Jadwal latihan tersedia", "Privat · ");
  await family.getByText("Privat", { exact: true }).waitFor();
  await checkIn.tap();
  await family.getByText("Absensi tercatat", { exact: true }).waitFor();
  const updated = await db.pass.findUniqueOrThrow({ where: { id: pass.id } });
  assert.equal(updated.remaining, pass.remaining - 1);
  console.log(
    "Pengingat besok tetap menampilkan check-in hari ini, satu debit.",
  );

  await instructor.bringToFront();
  await button(instructor, "Kembali ke jadwal").tap();
  await button(instructor, "Buka sesi " + session.groupName).tap();
  await attendance
    .locator('option[value="present"]:checked')
    .waitFor({ state: "attached" });
  await button(instructor, "Laporan latihan").tap();
  const exercise = field(instructor, "Exercise");
  const result = field(instructor, "Result");
  await exercise.fill("Meluncur");
  await result.fill("Raka meluncur 3 meter");
  // Headless windows need an explicit focus event to simulate returning to a tab.
  async function refocus() {
    const refreshed = instructor.waitForResponse(base + "/api/portal");
    await instructor.evaluate(() => window.dispatchEvent(new Event("focus")));
    assert.ok((await refreshed).ok());
  }
  await refocus();
  assert.equal(await result.inputValue(), "Raka meluncur 3 meter");
  async function publish() {
    await button(instructor, "Simpan & publikasikan").tap();
    await instructor
      .getByText("Laporan dipublikasikan.", { exact: true })
      .waitFor();
  }
  await publish();
  console.log(
    "Pelatih dapat melaporkan check-in baru dan draf bertahan saat data diperbarui.",
  );

  await family.bringToFront();
  await profile.selectOption({ label: "Alya Putri" });
  await follow("Laporan latihan tersedia", session.groupName);
  const selected = family.locator("article.inset");
  await selected.getByText(/Raka meluncur 3 meter/).waitFor();
  await family.reload();
  await selected.getByText(/Raka meluncur 3 meter/).waitFor();
  assert.equal(await profile.inputValue(), String(studentId));
  const before = await reportNotice();
  assert.ok(before.readAt);
  assert.equal((await reportNotice()).readAt, before.readAt);
  await instructor.bringToFront();
  await result.fill("Raka meluncur 8 meter");
  await publish();
  const after = await reportNotice();
  assert.equal(after.id, before.id);
  assert.equal(after.readAt, null);
  assert.ok(after.sentAt > before.sentAt);
  await family.bringToFront();
  await follow("Laporan latihan tersedia", session.groupName);
  await selected.getByText(/Raka meluncur 8 meter/).waitFor();
  assert.ok((await reportNotice()).readAt);
  console.log(
    "Profil dan laporan dipertahankan, revisi muncul sebagai pengingat baru.",
  );

  // Another tab publishes the same report while this coach is still editing.
  await result.fill("Draf lokal");
  const other = await instructor.context().newPage();
  await other.goto(instructor.url());
  await field(other, "Result").fill("Koreksi dari tab kedua");
  await button(other, "Simpan & publikasikan").tap();
  await other.getByText("Laporan dipublikasikan.", { exact: true }).waitFor();
  await other.close();
  await instructor.bringToFront();
  await refocus();
  await instructor.getByText("Laporan murid ini telah diperbarui.").waitFor();
  assert.equal(await result.inputValue(), "Draf lokal");
  assert.ok(await button(instructor, "Simpan & publikasikan").isDisabled());
  await button(instructor, "Gunakan laporan terbaru").tap();
  assert.equal(await result.inputValue(), "Koreksi dari tab kedua");
  console.log("Laporan yang direvisi di tab lain tidak tertimpa draf lama.");

  await button(family, "Paket saya").tap();
  await field(family, "Paket").selectOption(String(future.id));
  await family.getByText("Masa aktif · 35 hari tersisa").waitFor();
  // Simulate a historical overbooking. The portal must not promise a usable slot.
  await db.pass.update({ where: { id: pass.id }, data: { remaining: 0 } });
  await button(family, "Ringkasan").tap();
  await family.reload();
  await family.getByText(/Sesi paket sudah habis/).waitFor();
  assert.equal(await profile.inputValue(), String(studentId));
  assert.ok(
    !(await reminders()).some(
      (r) => r.studentId === studentId && r.kind === "schedule",
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Sisa hari dibatasi masa berlaku, saldo habis menonaktifkan pengingat jadwal.",
  );
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
