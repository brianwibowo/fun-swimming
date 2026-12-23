const assert = require("node:assert/strict");
const { withBrowserApp } = require("./browser-environment.cjs");
const { hashPassword } = require("../dist/api/password.js");
const { recordAttendance } = require("../dist/api/attendance.js");
const { checkSchedule, checkReminders } = require("./usability/reminders.cjs");
const { inspectMobile } = require("./usability/mobile.cjs");
const enroll = require("./usability/enrollment.cjs");
const { family, coach, review } = require("./usability/session.cjs");

async function prepareClass(db) {
  // Start this fixture's session in the current WIB minute, with normal check-in rules.
  const wib = new Date(Date.now() + 7 * 3600000).toISOString();
  const fixture = {
    childName: "Tara Prameswari",
    parentName: "Anisa Prameswari",
    phone: "081290487631",
    studentEmail: "keluarga.tara@example.test",
    coachEmail: "pelatih.cempaka@example.test",
    password: "secret123",
    groupName: "Grup Anak Cempaka",
    lessonDate: wib.slice(0, 10),
    reportText: "Tara berhasil meluncur tiga meter dengan papan.",
  };
  const instructor = await db.coach.create({
    data: {
      name: "Pelatih Cempaka",
      accounts: {
        create: {
          name: "Pelatih Cempaka",
          role: "coach",
          email: fixture.coachEmail,
          passwordHash: await hashPassword(fixture.password),
        },
      },
    },
  });
  const peer = await db.pass.findFirstOrThrow({
    where: {
      program: "Grup Anak",
      access: "active",
      remaining: { gt: 0 },
      start: { lte: fixture.lessonDate },
      OR: [{ end: null }, { end: { gte: fixture.lessonDate } }],
    },
    orderBy: { id: "asc" },
  });
  const lesson = await db.lesson.create({
    data: {
      coachId: instructor.id,
      coach: instructor.name,
      groupName: fixture.groupName,
      program: "Grup Anak",
      date: fixture.lessonDate,
      time: wib.slice(11, 16),
      duration: 120,
      capacity: 5,
      bookings: { create: { studentId: peer.studentId, passId: peer.id } },
    },
    include: { bookings: true },
  });
  await db.$transaction((tx) =>
    recordAttendance(tx, lesson.bookings[0], "present"),
  );
  return fixture;
}

async function verifyRecords(db, fixture) {
  const records = await db.student.findMany({
    where: { name: fixture.childName },
    include: {
      passes: { include: { invoices: { include: { payments: true } } } },
      bookings: {
        include: {
          changes: true,
          lesson: true,
          evaluation: true,
          reportAuthor: { select: { email: true, coachId: true } },
        },
      },
      accounts: {
        include: { account: { select: { email: true, role: true } } },
      },
    },
  });
  assert.equal(records.length, 1);
  const [student] = records;
  assert.equal(student.accounts.length, 1);
  assert.deepEqual(student.accounts[0].account, {
    role: "student",
    email: fixture.studentEmail,
  });
  assert.equal(student.passes.length, 1);
  const [pass] = student.passes;
  assert.deepEqual([pass.credits, pass.remaining], [4, 3]);
  assert.equal(pass.invoices.length, 1);
  const [invoice] = pass.invoices;
  assert.equal(invoice.amount, 200000);
  assert.deepEqual(
    invoice.payments.map((p) => p.amount),
    [50000],
  );
  assert.equal(student.bookings.length, 1);
  const [booking] = student.bookings;
  assert.equal(booking.passId, pass.id);
  assert.equal(booking.lesson.groupName, fixture.groupName);
  assert.equal(booking.status, "present");
  assert.equal(booking.charged, true);
  assert.deepEqual(
    booking.changes.map((change) => change.delta),
    [-1],
  );
  assert.equal(booking.progress, fixture.reportText);
  assert.equal(booking.evaluation.exercise, "Meluncur dengan papan");
  assert.ok(booking.reportedAt);
  assert.equal(booking.lesson.date, fixture.lessonDate);
  assert.equal(booking.reportAuthor.email, fixture.coachEmail);
  assert.equal(booking.reportAuthor.coachId, booking.lesson.coachId);
}

async function deviceJourney({ browser, base, db }, mobile) {
  const viewport = mobile
    ? { width: 390, height: 844 }
    : { width: 1440, height: 900 };
  const device = viewport.width + "×" + viewport.height;
  const fixture = await prepareClass(db);
  const contexts = [];
  const observations = new Set();
  const errors = [];
  let steps = 0;
  const observe = (message) => observations.add(message);
  async function login(role, email) {
    const context = await browser.newContext({
      viewport,
      hasTouch: mobile,
      isMobile: mobile,
      locale: "id-ID",
      timezoneId: "Asia/Jakarta",
    });
    contexts.push(context);
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", (error) => errors.push(error.message));
    const press = (locator) => (mobile ? locator.tap() : locator.click());
    async function step(label, action) {
      try {
        await action();
        const width = await page.evaluate(
          () => document.documentElement.scrollWidth,
        );
        if (width > viewport.width + 1)
          observe(label + ": halaman melebar sampai " + width + " px.");
        steps++;
        console.log("  OK " + role + " · " + label);
      } catch (error) {
        throw new Error(device + " · " + role + " · " + label, {
          cause: error,
        });
      }
    }
    async function navigate(label) {
      if (mobile)
        await press(page.getByRole("button", { name: "Menu", exact: true }));
      const sidebar = page.locator("aside").getByRole("navigation");
      await press(sidebar.getByRole("button").filter({ hasText: label }));
    }
    await step("Masuk melalui formulir email dan sandi", async () => {
      await page.goto(base);
      await page.getByLabel("Email", { exact: true }).fill(email);
      await page.locator('input[type="password"]').fill(fixture.password);
      await press(page.getByRole("button", { name: "Masuk ke dashboard" }));
      await page.locator(".content h1").waitFor();
    });
    return { page, step, navigate, press, observe, fixture, mobile };
  }
  try {
    console.log("\n" + device + " · Chromium " + browser.version());
    const admin = await login("Admin", "admin@funswim.test");
    await enroll(admin);
    const siswa = await login("Siswa", fixture.studentEmail);
    await checkSchedule(siswa);
    await family(siswa);
    const pelatih = await login("Pelatih", fixture.coachEmail);
    await coach(pelatih);
    await siswa.page.bringToFront();
    await siswa.page.reload();
    await review(siswa);
    await verifyRecords(db, fixture);
    await checkReminders({ db, base, admin, siswa, pelatih });
    if (mobile) await inspectMobile(admin, pelatih, siswa);
    assert.deepEqual(errors, [], "Galat JavaScript di browser");
    console.log(
      device + " · " + steps + " tahap selesai; data dan saldo cocok.",
    );
  } finally {
    for (const observation of observations)
      console.log("  Observasi · " + observation);
    for (const context of contexts) await context.close();
  }
}

(async () => {
  for (const mobile of [false, true]) {
    await withBrowserApp({}, (app) => deviceJourney(app, mobile));
  }
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
