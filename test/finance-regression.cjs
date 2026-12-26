const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { withBrowserApp } = require("./browser-environment.cjs");
const { dayInJakarta } = require("../dist/shared/workflow.js");

const day = (offset) => dayInJakarta(new Date(Date.now() + offset * 86400000));
const button = (scope, name) =>
  scope.getByRole("button", { name, exact: true });

async function rupiah(input, value, display) {
  await input.clear();
  await input.pressSequentially(value);
  assert.equal(await input.inputValue(), display);
  assert.ok(await input.evaluate((field) => field.checkValidity()));
}

async function bookings(page, base, db) {
  const student = await db.student.findFirstOrThrow({
    where: { name: "Alya Putri" },
  });
  const { coachId } = await db.adminAccount.findUniqueOrThrow({
    where: { email: "pelatih@funswim.test" },
  });
  const date = day(10);
  const d = page.getByRole("dialog");
  const field = (label) => d.getByLabel(label);
  const click = (name) => button(d, name).click();
  const close = async () => {
    await click("Tutup");
    await d.waitFor({ state: "hidden" });
  };

  await button(page.locator("aside"), "Katalog Layanan").click();
  const card = page
    .locator(".service-card")
    .filter({ hasText: "Privat Gold" })
    .first();
  const option = card.locator(".package-option").first();
  await card.locator("summary").click();
  await button(option, "Edit paket").click();
  const planName = await field("Nama paket").inputValue();
  await rupiah(field("Harga katalog (Rp)"), "600.000", "600.000");
  await click("Simpan paket");
  await d.waitFor({ state: "hidden" });
  assert.equal(
    (await db.plan.findUniqueOrThrow({ where: { name: planName } })).price,
    600000,
  );

  async function request(name, time, amount, warning) {
    if (!(await card.locator("details").evaluate((el) => el.open)))
      await card.locator("summary").click();
    await button(option, "Booking layanan").click();
    const price = field("Nominal tagihan (Rp)");
    assert.equal(await price.inputValue(), "600.000");
    await price.clear();
    await price.pressSequentially("400.");
    await price.press("Backspace");
    assert.equal(await price.inputValue(), "400");
    await price.pressSequentially(".00");
    assert.equal(await price.evaluate((el) => el.validity.valid), false);
    await rupiah(price, amount, "400.000");
    await field("Nama peserta").fill(name);
    await field("Nomor WhatsApp").fill("081159991012");
    await field("Tanggal layanan").fill(date);
    await field("Jam mulai (WIB)").fill(time);
    await field("Pelatih").selectOption(String(coachId));
    if (warning)
      await d.getByRole("alert").filter({ hasText: warning }).waitFor();
    else assert.equal(await d.getByRole("alert").count(), 0);
    const [response] = await Promise.all([
      page.waitForResponse(base + "/api/service-bookings"),
      click("Simpan booking layanan"),
    ]);
    assert.equal(response.status(), 201);
    const { id } = await response.json();
    const invoice = await db.invoice.findUniqueOrThrow({ where: { id } });
    assert.equal(invoice.amount, 400000);
    await d.getByText("Menunggu profil").waitFor();
    return invoice;
  }

  const invoice = await request("Alya Uji", "15:15", "400.000");
  await d.locator(".invoice-link summary").click();
  await field("Profil murid terdaftar").selectOption(String(student.id));
  await click("Aktifkan paket untuk murid");
  await d.getByText("Menunggu jadwal").waitFor();
  const member = await d.getByText(/Profil tertaut/).innerText();
  assert.match(member, /Alya Putri/);
  const memberId = member.match(/FSC-\d+-\d+/)[0];
  const number = await d.locator(".invoice-print h2").innerText();
  const { passId } = await db.invoice.findUniqueOrThrow({
    where: { id: invoice.id },
  });
  assert.equal(await db.booking.count({ where: { passId } }), 0);
  await close();
  await request("Tamu kedua", "15:30", "400000", /Ada permintaan lain/);
  await close();
  await button(page, "Booking terbaru").click();
  const row = page.getByRole("row").filter({ hasText: "Alya Uji" });
  await row.getByText("Menunggu jadwal").waitFor();
  await button(row, "Detail pembayaran").click();
  await click("Jadwalkan sesi");
  await click("Buat pertemuan baru");
  assert.equal(
    await d.getByLabel("Tanggal", { exact: true }).inputValue(),
    date,
  );
  assert.equal(await field("Mulai (WIB)").inputValue(), "15:15");
  assert.equal(await field("Pelatih (opsional)").inputValue(), String(coachId));
  await click("Buat pertemuan dan daftarkan murid");
  await button(d, student.name).waitFor();
  await close();
  await row.getByText("Sesi tercatat").waitFor();
  assert.equal(
    await db.booking.count({ where: { passId, studentId: student.id } }),
    1,
  );
  await button(page, "Layanan").click();
  await request("Tamu ketiga", "15:30", "400.000", /sudah mengajar/);
  await close();

  await button(page.locator("aside"), "Keuangan").click();
  const search = page.getByPlaceholder("Cari nomor invoice, murid, atau paket");
  for (const query of ["Alya Uji", "Alya Putri", memberId]) {
    await search.fill(query);
    await button(page, number).waitFor();
  }
  await button(page, number).click();
  await d.getByText("Sesi tercatat").waitFor();
  await click("Batalkan invoice");
  await d.getByText(/Paket dan jadwal murid tetap tersimpan/).waitFor();
  await field("Alasan pembatalan invoice").fill("Penagihan ulang");
  await click("Konfirmasi pembatalan");
  await d.getByText("Invoice dibatalkan.", { exact: true }).waitFor();
  assert.equal(await db.booking.count({ where: { passId } }), 1);
  assert.equal(
    (await db.pass.findUniqueOrThrow({ where: { id: passId } })).access,
    "active",
  );
  await close();
  console.log("Rupiah, booking, jadwal, profil tertaut dan pembatalan lulus.");
}

async function payroll(page, base, db) {
  await button(page, "Rekap penggajian").click();
  const dialog = page.getByRole("dialog");
  const url = base + "/api/payrolls";
  const coach = await db.coach.findFirstOrThrow({ where: { active: true } });
  const begin = async (start, end) => {
    await button(page, "Tambah honor").click();
    await dialog.getByLabel("Pelatih terdaftar").selectOption(String(coach.id));
    await dialog.getByLabel("Awal periode").fill(start);
    await dialog.getByLabel("Akhir periode").fill(end);
  };
  await begin(day(-3), day(-2));
  await rupiah(dialog.getByLabel("Nominal honor (Rp)"), "150.000", "150.000");
  await button(dialog, "Simpan rekap").click();
  await button(page, "Tandai dibayar").click();
  await button(dialog, "Catat pembayaran honor").click();
  await dialog.waitFor({ state: "hidden" });
  const expense = await db.expense.findFirstOrThrow({
    include: { payroll: true },
  });
  assert.equal(expense.payroll.amount, 150000);
  await begin(day(-2), day(-1));
  await dialog
    .getByRole("alert")
    .filter({ hasText: /bertumpang tindih/ })
    .waitFor();
  assert.ok(await button(dialog, "Simpan rekap").isDisabled());
  await dialog.getByLabel("Awal periode").fill(day(-1));
  assert.ok(await button(dialog, "Simpan rekap").isEnabled());

  const entry = (start, end) => ({
    coachId: coach.id,
    amount: 135000,
    requestKey: randomUUID(),
    start,
    end,
  });
  const create = (data) => page.request.post(url, { data });
  assert.equal((await create(entry(day(-2), day(-1)))).status(), 409);
  const pair = await Promise.all([
    create(entry(day(-6), day(-5))),
    create(entry(day(-5), day(-4))),
  ]);
  assert.deepEqual(pair.map((res) => res.status()).sort(), [201, 409]);

  // Two unpaid overlapping recaps can still exist from before this release.
  const legacy = await Promise.all(
    [day(-10), day(-9)].map((start) =>
      db.payroll.create({
        data: { ...entry(start, day(-8)), coachName: coach.name },
      }),
    ),
  );
  const pay = (id) =>
    page.request.put(url + "/" + id + "/pay", { data: { date: day(0) } });
  const payments = await Promise.all(legacy.map(({ id }) => pay(id)));
  assert.deepEqual(payments.map((res) => res.status()).sort(), [200, 409]);
  assert.equal(await db.expense.count(), 2);
  console.log("Honor rupiah, periode beririsan dan pembayaran paralel lulus.");
}

withBrowserApp({}, async ({ browser, base, db }) => {
  const page = await browser.newPage({
    locale: "id-ID",
    timezoneId: "Asia/Jakarta",
  });
  page.setDefaultTimeout(8000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto(base);
  await page.getByLabel("Email", { exact: true }).fill("admin@funswim.test");
  await page.locator("input[type=password]").fill("secret123");
  await button(page, "Masuk ke dashboard").click();
  await bookings(page, base, db);
  await payroll(page, base, db);
  assert.deepEqual(errors, []);
}).catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
