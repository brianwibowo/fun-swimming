const assert = require("node:assert/strict");
const { dayInJakarta } = require("../dist/shared/workflow.js");

async function checkGroups(page, base, db) {
  const dialog = page.getByRole("dialog");
  const button = (name) => page.getByRole("button", { name, exact: true });
  const submit = (name) =>
    dialog.getByRole("button", { name, exact: true }).click();
  const assignment = dialog.getByLabel("Pelatih (opsional)");
  const location = dialog.getByLabel("Lokasi / lapangan");

  await button("Kalender").click();
  await button("Buat pertemuan").click();
  assert.equal(await assignment.inputValue(), "");
  await location.fill("Kolam Timur");
  await dialog.getByLabel("Mulai (WIB)").fill("21:15");
  await submit("Buat pertemuan");
  await dialog.getByText(/Belum ditentukan · Kolam Timur/).waitFor();
  await submit("Edit jadwal");
  assert.equal(await assignment.inputValue(), "");
  await location.fill("Kolam Barat");
  await submit("Simpan jadwal");
  await dialog.getByText(/Belum ditentukan · Kolam Barat/).waitFor();
  await submit("Tutup");
  const calendar = page.locator(".calendar-sessions");
  await calendar
    .getByRole("button", { name: /Belum ditentukan · Kolam Barat/ })
    .click();
  await dialog.getByText(/Belum ditentukan · Kolam Barat/).waitFor();
  await submit("Tutup");
  const unassigned = await db.lesson.findFirstOrThrow({
    where: { location: "Kolam Barat" },
  });
  assert.equal(unassigned.coachId, null);
  const noCoach = await page.request.put(
    base + "/api/lessons/" + unassigned.id + "/attendance",
    {
      data: {
        entries: [],
        previousCoachStatus: "scheduled",
        coachStatus: "excused",
      },
    },
  );
  assert.equal(noCoach.status(), 400);

  const yesterday = dayInJakarta(new Date(Date.now() - 86400000));
  const pass = await db.pass.findFirstOrThrow({
    where: {
      program: "Grup Anak",
      access: "active",
      remaining: { gt: 0 },
      start: { lte: yesterday },
      end: { gte: yesterday },
      student: { accounts: { none: {} } },
    },
    include: { student: true },
    orderBy: { id: "asc" },
  });
  const plan = await db.plan.findUniqueOrThrow({ where: { name: pass.name } });
  const { coach } = await db.adminAccount.findUniqueOrThrow({
    where: { email: "pelatih@funswim.test" },
    include: { coach: true },
  });
  const accounts = await db.adminAccount.count();
  const name = "Grup Flamboyan";
  const addMember = async (id) => {
    await dialog.getByLabel("Pilih murid").selectOption(String(id));
    await submit("Tambah murid");
  };
  await button("Grup latihan").click();
  await button("Tambah grup").click();
  await dialog.getByLabel("Nama grup").fill(name);
  await dialog.getByLabel("Kategori").selectOption(pass.program);
  await assignment.selectOption("manual");
  await dialog.getByLabel("Nama pelatih manual").fill(coach.name);
  await location.fill("Kolam Tengah");
  await addMember(pass.studentId);
  await submit("Simpan grup");
  await dialog.waitFor({ state: "hidden" });
  const group = await db.swimGroup.findFirstOrThrow({ where: { name } });
  assert.equal(group.manualCoach, coach.name);
  assert.equal(group.coachId, null);

  await button("Kalender").click();
  await button("Buat pertemuan").click();
  await dialog
    .getByLabel("Program dan kapasitas")
    .selectOption(String(plan.id));
  await dialog.getByLabel("Grup terdaftar").selectOption(String(group.id));
  assert.equal(await assignment.inputValue(), "manual");
  assert.equal(await location.inputValue(), "Kolam Tengah");
  await dialog.getByLabel("Tanggal", { exact: true }).fill(yesterday);
  await dialog.getByLabel("Mulai (WIB)").fill("09:00");
  await dialog
    .getByRole("combobox", { name: pass.student.name, exact: true })
    .selectOption(String(pass.id));
  await submit("Buat pertemuan");
  await dialog
    .getByRole("button", { name: pass.student.name, exact: true })
    .waitFor();
  assert.equal(await dialog.getByLabel(/Kehadiran pelatih/).count(), 0);
  await submit("Tutup");
  const session = await db.lesson.findFirstOrThrow({
    where: { groupId: group.id },
    include: { bookings: true },
  });
  assert.equal(session.coachId, null);
  assert.equal(session.coach, coach.name);
  assert.equal(session.location, "Kolam Tengah");
  assert.deepEqual(
    session.bookings.map((b) => b.passId),
    [pass.id],
  );
  assert.equal(await db.adminAccount.count(), accounts);

  // A manually entered namesake cannot see or manage the session.
  const other = await page.context().browser().newContext();
  try {
    const login = await other.request.post(base + "/api/auth/login", {
      data: { email: "pelatih@funswim.test", password: "secret123" },
    });
    assert.ok(login.ok());
    const { lessons } = await (
      await other.request.get(base + "/api/portal")
    ).json();
    assert.ok(lessons.length && !lessons.some((l) => l.id === session.id));
    const result = await other.request.put(
      base + "/api/lessons/" + session.id + "/attendance",
      {
        data: { entries: [] },
      },
    );
    assert.equal(result.status(), 403);
  } finally {
    await other.close();
  }

  await button("Grup latihan").click();
  await page
    .getByPlaceholder("Cari grup, kategori, pelatih, atau lokasi")
    .fill(name);
  await button(name).click();
  await submit("Keluarkan " + pass.student.name);
  await submit("Tutup");
  await button("Lanjut mengisi").click();
  await assignment.selectOption(String(coach.id));
  const replacement = await db.student.findFirstOrThrow({
    where: { name: "Alya Putri" },
  });
  await addMember(replacement.id);
  await submit("Simpan grup");
  await dialog.waitFor({ state: "hidden" });
  const updated = await db.swimGroup.findUniqueOrThrow({
    where: { id: group.id },
    include: { members: true },
  });
  assert.equal(updated.coachId, coach.id);
  assert.equal(updated.manualCoach, null);
  assert.deepEqual(
    updated.members.map((m) => m.studentId),
    [replacement.id],
  );
  const history = await db.lesson.findUniqueOrThrow({
    where: { id: session.id },
    include: { bookings: true },
  });
  assert.deepEqual(history, session);
}

module.exports = { checkGroups };
