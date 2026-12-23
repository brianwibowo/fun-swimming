const assert = require("node:assert/strict");
const { dayInJakarta } = require("../../dist/shared/workflow.js");

async function reminders(page) {
  const response = await page.request.get(
    new URL("/api/reminders", page.url()).href,
  );
  assert.equal(response.status(), 200);
  return response.json();
}

async function openNotification({ page, press }, text) {
  await page.bringToFront();
  await press(
    page.getByRole("button", { name: "Pusat pengingat", exact: true }),
  );
  const center = page.getByRole("dialog", { name: "Pusat pengingat" });
  await press(center.getByRole("button").filter({ hasText: text }));
  await center.waitFor({ state: "hidden" });
}

async function checkSchedule(siswa) {
  await siswa.step("Buka jadwal murid terkait dari pengingat", async () => {
    const [first, second] = await Promise.all([
      reminders(siswa.page),
      reminders(siswa.page),
    ]);
    assert.equal(first.length, 1);
    assert.equal(first[0].kind, "schedule");
    assert.equal(first[0].id, second[0].id);
    await openNotification(
      siswa,
      "Jadwal latihan tersedia · " + siswa.fixture.childName,
    );
    assert.ok((await reminders(siswa.page))[0].readAt);
  });
}

async function checkReminders({ db, base, admin, siswa, pelatih }) {
  const { fixture } = siswa;
  await siswa.step("Buka pengingat laporan yang sudah terbit", async () => {
    const items = await reminders(siswa.page);
    assert.equal(items.length, 1);
    assert.equal(items[0].kind, "published");
    await openNotification(
      siswa,
      "Laporan latihan tersedia · " + fixture.childName,
    );
    await siswa.page
      .getByRole("article")
      .filter({ hasText: fixture.reportText })
      .waitFor();
    assert.ok((await reminders(siswa.page))[0].readAt);
  });

  const date = dayInJakarta(new Date(Date.now() - 86400000));
  const pass = await db.pass.findFirstOrThrow({
    where: {
      access: "active",
      program: "Grup Anak",
      remaining: { gte: 2 },
      start: { lte: date },
      end: { gte: date },
      student: { accounts: { none: {} } },
    },
    include: { student: true },
  });
  const coach = await db.coach.findFirstOrThrow({
    where: { accounts: { some: { email: fixture.coachEmail } } },
  });
  const plan = await db.plan.findUniqueOrThrow({ where: { name: pass.name } });
  const create = async (assignment, time) => {
    const api = base + "/api/lessons";
    const res = await admin.page.request.post(api, {
      data: { planId: plan.id, date, time, ...assignment },
    });
    assert.equal(res.status(), 201);
    const url = api + "/" + (await res.json()).id;
    const booked = await admin.page.request.post(url + "/bookings", {
      data: { passId: pass.id },
    });
    assert.equal(booked.status(), 201);
    const booking = await booked.json();
    const mark = await admin.page.request.put(url + "/attendance", {
      data: {
        entries: [{ bookingId: booking.id, version: 0, status: "present" }],
      },
    });
    assert.equal(mark.status(), 200);
    return booking.id;
  };
  await pelatih.step(
    "Buka satu pengingat sesi selesai dan publikasikan laporan",
    async () => {
      const manual = await create(
        { coachId: null, manualCoach: coach.name },
        "08:00",
      );
      const assigned = await create({ coachId: coach.id }, "10:00");
      const [one, two] = await Promise.all([
        reminders(pelatih.page),
        reminders(pelatih.page),
      ]);
      assert.equal(one.length, 1);
      assert.equal(one[0].bookingId, assigned);
      assert.equal(one[0].kind, "incomplete");
      assert.equal(one[0].id, two[0].id);
      assert.equal(
        await db.reminder.count({ where: { bookingId: manual } }),
        0,
      );
      assert.equal((await reminders(siswa.page)).length, 1);
      assert.equal(
        (
          await pelatih.page.request.get(
            base + "/api/bookings/" + manual + "/progress-history",
          )
        ).status(),
        403,
      );
      assert.ok((await reminders(admin.page)).some((r) => r.id === one[0].id));
      await openNotification(
        pelatih,
        "Lengkapi laporan latihan · " + pass.student.name,
      );
      const page = pelatih.page;
      assert.equal(
        await page
          .getByRole("combobox", { name: "Name", exact: true })
          .inputValue(),
        String(assigned),
      );
      await page.getByLabel("Exercise", { exact: true }).fill("Gerakan kaki");
      await page
        .getByLabel("Result", { exact: true })
        .fill("Gerakan semakin teratur.");
      await pelatih.press(
        page.getByRole("button", { name: "Simpan & publikasikan" }),
      );
      await page
        .getByText("Laporan dipublikasikan.", { exact: true })
        .waitFor();
      assert.equal((await reminders(page)).length, 0);
      assert.equal((await reminders(siswa.page)).length, 1);
      assert.equal(
        await db.reminder.count({
          where: { bookingId: assigned, kind: "incomplete" },
        }),
        1,
      );
    },
  );
}

module.exports = { checkSchedule, checkReminders };
