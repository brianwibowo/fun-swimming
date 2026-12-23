const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { dayInJakarta } = require("../dist/shared/workflow.js");

async function checkPayrollAccess(page, base, db) {
  const payroll = await db.payroll.findFirstOrThrow();
  const url = base + "/api/payrolls";
  assert.equal((await page.request.get(base + "/api/desk")).status(), 403);
  const create = await page.request.post(url, {
    data: {
      coachId: payroll.coachId,
      start: payroll.start,
      end: payroll.end,
      amount: payroll.amount,
      requestKey: randomUUID(),
    },
  });
  assert.equal(create.status(), 403);
  const pay = await page.request.put(url + "/" + payroll.id + "/pay", {
    data: { date: dayInJakarta() },
  });
  assert.equal(pay.status(), 403);
}

async function checkPayroll(page, base, db) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const metric = async (label) => {
    const value = await page
      .locator(".stat")
      .filter({ hasText: label })
      .locator("strong")
      .innerText();
    return Number(value.replace(/[^0-9-]/g, ""));
  };
  const day = dayInJakarta();
  const lesson = await db.lesson.findFirstOrThrow({
    where: {
      coachAttendance: "present",
      instructor: { active: true },
      date: { lt: day },
    },
    orderBy: { date: "desc" },
  });
  const { id: planId } = await db.plan.findFirstOrThrow({
    where: { enabled: true, program: lesson.program },
  });
  // A manually typed name can exactly match a registered coach.
  const manual = await page.request.post(base + "/api/lessons", {
    data: {
      planId,
      coachId: null,
      manualCoach: lesson.coach,
      date: lesson.date,
      time: "07:11",
      duration: 23,
    },
  });
  assert.equal(manual.status(), 201);
  const session = await manual.json();
  assert.equal(session.coachId, null);
  const attendance = await page.request.put(
    base + "/api/lessons/" + session.id + "/attendance",
    {
      data: {
        entries: [],
        previousCoachStatus: "scheduled",
        coachStatus: "present",
      },
    },
  );
  assert.equal(attendance.status(), 400);
  assert.equal(
    (await db.lesson.findUniqueOrThrow({ where: { id: session.id } }))
      .coachAttendance,
    "scheduled",
  );
  // Even a historical attendance row with only a manual label must not affect the total.
  await db.lesson.update({
    where: { id: session.id },
    data: { coachAttendance: "present" },
  });
  const linked = await db.lesson.findMany({
    where: {
      coachId: lesson.coachId,
      date: lesson.date,
      coachAttendance: "present",
    },
  });
  const minutes = linked.reduce((sum, l) => sum + l.duration, 0);
  const url = base + "/api/payrolls";
  const amount = 135000;
  const rejected = await page.request.post(url, {
    data: {
      manualCoach: lesson.coach,
      start: lesson.date,
      end: lesson.date,
      amount,
      requestKey: randomUUID(),
    },
  });
  assert.equal(rejected.status(), 400);

  await page.reload();
  await button("Rekap penggajian").click();
  await button("Tambah honor").click();
  const dialog = page.getByRole("dialog");
  await dialog
    .getByLabel("Pelatih terdaftar")
    .selectOption(String(lesson.coachId));
  await dialog.getByLabel("Awal periode").fill(lesson.date);
  await dialog.getByLabel("Akhir periode").fill(lesson.date);
  await dialog
    .getByText(
      "Kehadiran pelatih tercatat untuk " +
        linked.length +
        " sesi · " +
        minutes +
        " menit.",
      { exact: true },
    )
    .waitFor();
  await dialog.getByLabel("Nominal honor (Rp)").fill(String(amount));
  const [created] = await Promise.all([
    page.waitForResponse(url),
    button("Simpan rekap").click(),
  ]);
  assert.equal(created.status(), 201);
  const payroll = await created.json();
  assert.equal(payroll.coachId, lesson.coachId);
  assert.equal(payroll.amount, amount);
  const row = page.getByRole("row").filter({ hasText: lesson.coach });
  await row.getByText("Belum dibayar", { exact: true }).waitFor();
  assert.equal(await db.expense.count(), 0);
  await button("Pengeluaran").click();
  assert.equal(await metric("Honor belum dibayar"), amount);
  assert.equal(await metric("Pengeluaran bulan ini"), 0);
  const revenue = await metric("Penerimaan bulan ini");
  assert.equal(await metric("Saldo bersih bulan ini"), revenue);

  await button("Rekap penggajian").click();
  await row.getByRole("button", { name: "Tandai dibayar" }).click();
  assert.equal(await dialog.getByLabel("Tanggal pembayaran").inputValue(), day);
  const payUrl = url + "/" + payroll.id + "/pay";
  // Repeat the same payment twice while the UI's request is in flight.
  const [paid, retries] = await Promise.all([
    page.waitForResponse(payUrl),
    page.waitForRequest(payUrl).then((request) => {
      const data = request.postDataJSON();
      return Promise.all([
        page.request.put(payUrl, { data }),
        page.request.put(payUrl, { data }),
      ]);
    }),
    button("Catat pembayaran honor").click(),
  ]);
  const expense = await db.expense.findUniqueOrThrow({
    where: { payrollId: payroll.id },
  });
  assert.equal(await db.expense.count(), 1);
  assert.equal(expense.date, day);
  for (const response of [paid, ...retries]) {
    assert.equal(response.status(), 200);
    assert.equal((await response.json()).id, expense.id);
  }
  await row.getByText("Dibayar", { exact: true }).waitFor();
  assert.equal(await button("Tandai dibayar").count(), 0);
  await button("Pengeluaran").click();
  await row.getByText("Honor pelatih", { exact: true }).waitFor();
  await row
    .getByText("Rekap #" + payroll.id + " · ", { exact: false })
    .waitFor();
  assert.match(await row.innerText(), /Rp\s*135\.000/);
  await button("Ringkasan").click();
  assert.equal(await metric("Penerimaan bulan ini"), revenue);
  assert.equal(await metric("Pengeluaran bulan ini"), amount);
  assert.equal(await metric("Saldo bersih bulan ini"), revenue - amount);
  assert.equal(await metric("Honor belum dibayar"), 0);
}

module.exports = { checkPayroll, checkPayrollAccess };
