const assert = require("node:assert/strict");
const { dayInJakarta } = require("../dist/shared/workflow.js");
const { withBrowserApp } = require("./browser-environment.cjs");
const { checkPayroll, checkPayrollAccess } = require("./payroll.cjs");
const { checkThumbnails } = require("./service-thumbnails.cjs");
const { checkStudentImport } = require("./student-import.cjs");
const { checkGroups } = require("./groups.cjs");

function memberIdOf(child) {
  const year = dayInJakarta(new Date(child.createdAt)).slice(0, 4);
  return "FSC-" + year + "-" + String(child.id).padStart(4, "0");
}

async function checkMemberCard(page, profile, child) {
  await profile.selectOption(String(child.id));
  const card = page.locator(".member-card");
  await card.getByText(memberIdOf(child), { exact: true }).waitFor();
  await card.getByText(child.name, { exact: true }).waitFor();
  await page.locator(".role-welcome").getByText("Halo, " + child.name + "!").waitFor();
  const today = dayInJakarta();
  const active = child.passes.find(
    (p) => p.access === "active" && p.remaining > 0 &&
      p.start <= today && (!p.end || p.end >= today),
  );
  assert.ok(active?.program);
  await card.getByText(active.program, { exact: true }).waitFor();
  await card.getByText(/^active member$/i).waitFor();
}

async function checkUserPasswordEdit(page, browser, base) {
  const email = "uji-sandi@funswim.test";
  const field = (name) => page.getByLabel(name, { exact: true });
  const button = (name) => page.getByRole("button", { name, exact: true });
  await page.getByLabel("Peran").selectOption("admin");
  await field("Nama lengkap").fill("Admin Uji Sandi");
  await field("Email").fill(email);
  await field("Kata sandi awal").fill("awal-uji");
  await button("Tambah pengguna").click();
  const edit = page
    .getByRole("row")
    .filter({ hasText: email })
    .getByRole("button", { name: "Edit", exact: true });
  await edit.click();
  const password = field("Kata sandi baru");
  assert.equal(await password.count(), 0);
  await button("Ganti kata sandi").click();
  await password.fill("dibatalkan");
  await button("Batal ganti kata sandi").click();
  const update = page.waitForRequest(
    (req) => req.method() === "PUT" && /\/api\/users\/\d+$/.test(req.url()),
  );
  await button("Simpan perubahan").click();
  assert.equal(Object.hasOwn((await update).postDataJSON(), "password"), false);

  await edit.click();
  await button("Ganti kata sandi").click();
  assert.equal(await password.inputValue(), "");
  await password.fill("sandi-baru");
  await field("Konfirmasi kata sandi baru").fill("berbeda");
  await button("Simpan perubahan").click();
  await page.getByText("Konfirmasi kata sandi belum sama.").waitFor();
  await field("Konfirmasi kata sandi baru").fill("sandi-baru");
  await button("Simpan perubahan").click();
  await edit.waitFor();
  const target = await browser.newContext();
  try {
    const login = await target.request.post(base + "/api/auth/login", {
      data: { email, password: "sandi-baru" },
    });
    assert.ok(login.ok());
  } finally {
    await target.close();
  }
}

async function checkActionColors(actions, count, context) {
  await actions.first().waitFor();
  const styles = await actions.evaluateAll((controls) =>
    controls.map((control) => {
      const style = getComputedStyle(control);
      return [style.color, style.backgroundColor].join(" ");
    }),
  );
  assert.equal(new Set(styles).size, count, "Warna aksi harus berbeda di " + context);
}

async function checkBillingPicker(page, label, submitLabel, count) {
  const dialog = page.getByRole("dialog");
  const search = dialog.getByRole("combobox", { name: label, exact: true });
  const list = dialog.getByRole("listbox");
  const options = list.getByRole("option");
  const submit = dialog.getByRole("button", { name: submitLabel, exact: true });
  await list.waitFor();
  assert.equal(await search.inputValue(), "");
  assert.equal(await options.count(), count);
  assert.ok(await submit.isDisabled());
  await search.fill("tidak-ada-hasil-ini");
  assert.deepEqual(
    await search.evaluate((input) => ({
      field: getComputedStyle(input.parentElement).outlineStyle,
      input: getComputedStyle(input).outlineStyle,
    })),
    { field: "solid", input: "none" },
    "Hanya bingkai luar pencarian yang menunjukkan fokus",
  );
  assert.equal(await options.count(), 0);
  await search.clear();
  assert.equal(await options.count(), count);
  await search.press("Escape");
  await list.waitFor({ state: "hidden" });
  await search.click();
  await list.waitFor();
  return { search, options, submit };
}

async function openPayment(page, base, created) {
  const { invoices } = await (await page.request.get(base + "/api/desk")).json();
  const balance = (i) =>
    i.amount - i.payments.reduce((sum, p) => sum + (p.voidReason ? 0 : p.amount), 0);
  const unpaid = invoices.filter((i) => !i.cancelled && balance(i) > 0);
  const target = unpaid.find((i) =>
    created
      ? i.id === created.id
      : i.reservation && !i.payments.length && i.amount > 1000,
  );
  assert.ok(target);
  const number =
    "INV-FSC-" + target.issued.slice(0, 4) + "-" + String(target.id).padStart(4, "0");
  await page.getByRole("button", { name: "Tambah transaksi" }).click();
  const { search, options, submit } = await checkBillingPicker(
    page, "Invoice yang dibayar", "Lanjut ke pembayaran", unpaid.length,
  );
  if (created) {
    await search.fill("alya");
    assert.equal(await options.count(), 1);
    assert.ok((await options.innerText()).includes(number));
  }
  await search.fill(number);
  assert.equal(await options.count(), 1);
  assert.ok(await submit.isDisabled());
  await options.click();
  await submit.click();
  const detail = page.getByRole("dialog", { name: "Detail invoice" });
  await detail.getByText(number, { exact: true }).waitFor();
  assert.equal(
    await detail.getByLabel("Nominal diterima (Rp)").inputValue(),
    balance(target).toLocaleString("id-ID"),
  );
  return { detail, target };
}

async function checkBookingPayment(page, base) {
  const { detail, target } = await openPayment(page, base);
  const button = (name) => detail.getByRole("button", { name, exact: true });
  const entry = detail.locator(".payment-grid .payment-entry");
  const history = detail.locator(".payment-grid .payment-history");
  const amount = entry.getByLabel("Nominal diterima (Rp)");
  await history.getByText("0 transaksi", { exact: true }).waitFor();
  await entry.getByText(/^Lunas$/i).waitFor();

  const desktop = page.viewportSize();
  for (const viewport of [desktop, { width: 390, height: 844 }]) {
    await page.setViewportSize(viewport);
    const input = await entry.boundingBox();
    const log = await history.boundingBox();
    if (viewport === desktop) {
      assert.ok(input.x + input.width <= log.x, "Riwayat di kanan formulir");
      assert.ok(Math.abs(input.y - log.y) < 2, "Kedua panel sejajar");
    } else {
      assert.ok(input.y + input.height <= log.y, "Riwayat di bawah formulir");
      assert.ok(await detail.evaluate((d) => d.scrollWidth <= d.clientWidth));
    }
  }
  await page.setViewportSize(desktop);

  for (const invalid of [0, target.amount + 1]) {
    await amount.fill(String(invalid));
    assert.equal(await amount.evaluate((input) => input.validity.valid), false);
  }
  await amount.fill("1000");
  assert.equal(await amount.inputValue(), "1.000");
  await entry.getByText(/^Sebagian$/i).waitFor();
  const reference = "Pembayaran uji browser";
  await entry.getByLabel("Referensi pembayaran (opsional)").fill(reference);
  const [saved] = await Promise.all([
    page.waitForResponse(base + "/api/invoices/" + target.id + "/payments"),
    button("Simpan pembayaran").click(),
  ]);
  assert.equal(saved.status(), 201);
  assert.equal(saved.request().postDataJSON().amount, 1000);
  await history.getByText(reference).waitFor();
  await history.getByText("1 transaksi", { exact: true }).waitFor();
  assert.equal(await button("Batalkan invoice").count(), 0);
  assert.equal(await amount.inputValue(), (target.amount - 1000).toLocaleString("id-ID"));

  await page.emulateMedia({ media: "print" });
  try {
    assert.ok(await detail.locator(".invoice-totals").isVisible());
    assert.ok(await history.getByText(reference).isVisible());
    assert.ok(await detail.locator(".invoice-actions").isHidden());
    assert.ok(await entry.isHidden());
    assert.ok(await button("Koreksi").isHidden());
  } finally {
    await page.emulateMedia({ media: "screen" });
  }

  await amount.fill("500");
  await button("Koreksi").click();
  await button("Tutup formulir").click();
  assert.equal(await amount.inputValue(), "500", "Draf tetap ada saat koreksi ditutup");
  await button("Koreksi").click();
  const reason = "Salah catat penerimaan";
  await detail.locator('textarea[name="reason"]').fill(reason);
  await button("Konfirmasi koreksi").click();
  await history.getByText(reason).waitFor();
  assert.equal(await button("Koreksi").count(), 0);
  assert.equal(await amount.inputValue(), target.amount.toLocaleString("id-ID"));
  await button("Simpan pembayaran").click();
  await history.getByText("2 transaksi", { exact: true }).waitFor();
  assert.ok(await entry.isHidden(), "Invoice lunas tidak boleh menerima pembayaran lagi");
  await detail.getByText(/^Lunas$/i).first().waitFor();
  await button("Tutup").click();
}

async function checkInvoiceAmount(page, base) {
  const button = (name) => page.getByRole("button", { name, exact: true });
  const { students, passes, invoices } = await (
    await page.request.get(base + "/api/desk")
  ).json();
  const billed = new Set(invoices.filter((i) => !i.cancelled).map((i) => i.passId));
  const available = passes.filter((p) => !billed.has(p.id));
  const alya = students.find((s) => s.name === "Alya Putri");
  const pass = available.find((p) => p.studentId === alya.id);
  await button("Pembayaran").click();
  await button("Buat invoice").click();
  const { search, options, submit } = await checkBillingPicker(
    page, "Paket tanpa invoice", "Terbitkan invoice", available.length,
  );
  await search.fill("nara maharani");
  assert.equal(await options.count(), 2);
  assert.equal(await options.filter({ hasText: "Hydrotherapy" }).count(), 1);
  assert.equal(await options.filter({ hasText: "Privat Gold" }).count(), 1);
  for (const query of [memberIdOf(alya), "+" + alya.contact.phone, "aLyA"]) {
    await search.fill(query);
    assert.equal(await options.count(), 1, query);
    assert.match(await options.innerText(), /Alya Putri/);
  }
  assert.ok(await submit.isDisabled());
  await search.press("ArrowDown");
  await search.press("Enter");
  const amount = page.getByLabel("Tagihan murid ini (Rp)", { exact: true });
  const valid = () => amount.evaluate((input) => input.validity.valid);
  assert.equal(await amount.inputValue(), pass.price.toLocaleString("id-ID"));
  await amount.clear();
  await amount.pressSequentially("7000000");
  assert.equal(await amount.inputValue(), "7.000.000");
  await amount.evaluate((input) => input.setSelectionRange(2, 2));
  await amount.press("Backspace");
  assert.equal(await amount.inputValue(), "0");
  assert.equal(await valid(), true);
  await amount.clear();
  assert.equal(await amount.inputValue(), "");
  assert.equal(await valid(), false);
  await amount.fill("2000000000");
  assert.equal(await amount.inputValue(), "2.000.000.000");
  assert.equal(await valid(), true);
  await amount.fill("2000000001");
  assert.equal(await valid(), false);

  await amount.clear();
  await page.keyboard.insertText("Rp 7.000.000");
  assert.equal(await amount.inputValue(), "7.000.000");
  assert.equal(await valid(), true);
  const [created] = await Promise.all([
    page.waitForResponse(base + "/api/invoices"),
    button("Terbitkan invoice").click(),
  ]);
  assert.equal(created.request().postDataJSON().passId, pass.id);
  assert.equal(created.request().postDataJSON().amount, 7000000);
  assert.equal(created.status(), 201);
  const invoice = await created.json();
  assert.equal(invoice.amount, 7000000);
  await page.getByRole("dialog", { name: "Detail invoice" }).waitFor();
  const actions = page.getByRole("group", { name: "Aksi invoice" });
  await checkActionColors(actions.locator("button, a"), 4, "detail invoice");
  await button("Batalkan invoice").click();
  await button("Konfirmasi pembatalan").waitFor();
  assert.equal(await button("Catat pembayaran").count(), 0);
  await button("Tutup formulir").click();
  await button("Catat pembayaran").click();
  await button("Simpan pembayaran").waitFor();
  assert.ok(
    await page.getByLabel("Nominal diterima (Rp)").evaluate(
      (input) => input === document.activeElement,
    ),
  );
  await button("Batalkan invoice").waitFor();
  await button("Tutup").click();
  await openPayment(page, base, invoice);
  await button("Tutup").click();
}

async function checkStatusCards(page, fieldLabel, statuses, otherStatus) {
  const cards = page.locator(".stats .stat");
  const dropdown = page.getByLabel(fieldLabel, { exact: true });
  const snapshot = () =>
    cards.evaluateAll((nodes) =>
      nodes.map((node) => ({
        name: node.querySelector(".stat-label").textContent,
        pressed: node.getAttribute("aria-pressed"),
        color: getComputedStyle(node).backgroundColor,
      })),
    );
  const initial = await snapshot();
  const neutral = initial[0].color;
  async function check(expected) {
    for (const card of await snapshot()) {
      const filterable = Object.hasOwn(statuses, card.name);
      assert.equal(
        card.pressed,
        filterable ? String(card.name === expected) : null,
        card.name,
      );
      assert.equal(card.color !== neutral, card.name === expected, card.name);
    }
  }
  await check(null);
  await page.getByRole("button", { name: "Filter", exact: true }).click();
  for (const [name, status] of Object.entries(statuses)) {
    await cards.filter({ has: page.getByText(name, { exact: true }) }).click();
    assert.equal(await dropdown.inputValue(), status);
    await check(name);
  }
  await dropdown.selectOption(otherStatus);
  await check(null);
  const [name, status] = Object.entries(statuses)[0];
  await dropdown.selectOption(status);
  await check(name);
  const firstCard = cards.filter({
    has: page.getByText(name, { exact: true }),
  });
  await firstCard.click();
  assert.equal(await dropdown.inputValue(), "");
  await check(null);
  await firstCard.click();
  await page.getByRole("button", { name: "Bersihkan semua" }).click();
  assert.equal(await dropdown.inputValue(), "");
  await check(null);
}
async function checkEnrollment(page) {
  const dialog = page.getByRole("dialog");
  await page
    .getByRole("button", { name: "Daftarkan murid", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Dewasa / Lansia" }).click();
  await dialog.getByLabel("Nama lengkap").fill("Murid Uji Alur");
  await dialog.getByLabel("Tempat lahir").fill("Bandung");
  await dialog.getByLabel("Tanggal lahir").fill("1998-04-12");
  await dialog.getByLabel("Nomor WhatsApp").fill("081234567891");
  await dialog
    .getByRole("button", { name: "Daftarkan murid", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Tambah paket" }).click();
  await dialog
    .getByLabel("Paket dari katalog")
    .selectOption({ label: "Kelas Grup Dewasa" });
  await dialog
    .getByRole("button", { name: "Aktifkan paket", exact: true })
    .click();
  await dialog.getByRole("button", { name: "Catat pembayaran" }).click();
  await dialog.getByLabel("Nominal diterima (Rp)").fill("5000");
  await dialog.getByRole("button", { name: "Simpan pembayaran" }).click();
  await dialog.getByRole("button", { name: "Koreksi", exact: true }).waitFor();
  await dialog.getByRole("button", { name: "Tutup", exact: true }).click();
  await dialog.getByRole("button", { name: "Jadwalkan sesi" }).click();
  await dialog.getByRole("button", { name: "Buat pertemuan baru" }).click();
  await dialog.getByLabel("Kelompok (opsional)").fill("Kelas Uji Alur");
  await dialog.getByLabel("Pelatih (opsional)").selectOption({ index: 1 });
  const inFiveDays = new Date(Date.now() + 5 * 86400000)
    .toISOString()
    .slice(0, 10);
  await dialog.getByLabel("Tanggal", { exact: true }).fill(inFiveDays);
  await dialog.getByLabel("Mulai (WIB)").fill("21:37");
  const [creation] = await Promise.all([
    page.waitForResponse((r) => r.url().endsWith("/api/lessons") && r.request().method() === "POST"),
    dialog.getByRole("button", { name: "Buat pertemuan dan daftarkan murid" }).click(),
  ]);
  assert.equal(creation.status(), 201);
  assert.ok(creation.request().postDataJSON().singlePassId > 0);
  await dialog.getByRole("heading", { name: "Kelas Uji Alur", exact: true }).waitFor();
  await dialog
    .getByRole("button", { name: "Murid Uji Alur", exact: true })
    .waitFor();
  await dialog.getByText(/sisa 4 sesi/).waitFor();
  await dialog.getByRole("button", { name: "Tutup", exact: true }).click();
}

async function checkRosterRemoval(page, base, db) {
  const pupil = "Uji Pemulihan Murid";
  const coach = "Uji Pemulihan Pelatih";
  const student = await db.student.create({ data: { name: pupil, answers: {} } });
  await db.coach.create({ data: { name: coach } });
  const pass = await db.pass.create({
    data: {
      studentId: student.id, name: "Paket Pemulihan", program: "Grup Anak",
      start: "2025-01-01", price: 120000, credits: 4, remaining: 4,
      invoices: { create: { amount: 120000, issued: "2025-01-01", due: "2025-01-01" } },
    },
    include: { invoices: true },
  });
  const button = (name) => page.getByRole("button", { name, exact: true });
  const dialog = page.getByRole("dialog");
  await page.reload();
  for (const [route, term, label] of [
    ["members", pupil, "keanggotaan"],
    ["students", pupil, "murid"],
    ["coaches", coach, "pelatih"],
  ]) {
    const search = page.locator(".content .table-search input").first();
    const open = async () => {
      await page.goto(base + "/#" + route);
      await search.fill(term);
    };
    await open();
    const remove = page.getByRole("row").filter({ hasText: term }).getByRole("button", { name: /^Hapus / });
    await remove.click();
    await dialog.getByText(term, { exact: true }).waitFor();
    await button("Batal").click();
    await remove.click();
    await button("Hapus " + label).click();
    await dialog.waitFor({ state: "hidden" });
    assert.equal(await remove.count(), 0);
    if (route !== "coaches") {
      await page.goto(base + "/#finance");
      const number = "INV-FSC-2025-" + String(pass.invoices[0].id).padStart(4, "0");
      await page.getByPlaceholder("Cari nomor invoice, murid, atau paket").fill(number);
      await button(number).click();
      await dialog.getByText(pupil, { exact: true }).waitFor();
      await dialog.getByText(/Paket Pemulihan · 4 sesi/).waitFor();
      await button("Tutup").click();
    }
    await open();
    await page.reload();
    await page.getByRole("button", { name: /^Dihapus \(/ }).click();
    await dialog.getByRole("searchbox").fill(term);
    await button("Pulihkan").click();
    await dialog.waitFor({ state: "hidden" });
    await search.fill(term);
    await remove.waitFor();
  }
}

withBrowserApp({ demoPreview: true, verifySeed: true }, async ({ browser, base, db }) => {
    for (const [role, navs] of Object.entries({
      admin: [
        "Dashboard",
        "Data Murid",
        "Data Pelatih",
        "Jadwal & Sesi",
        "Katalog Layanan",
        "Keuangan",
        "Keanggotaan",
        "Pengaturan",
      ],
      pelatih: ["Dashboard", "Jadwal & Sesi", "Katalog Layanan"],
      siswa: ["Beranda", "Katalog Layanan"],
    })) {
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 },
      });
      const p = await ctx.newPage();
      const errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      await p.goto(base);
      await p.getByLabel("Email", { exact: true }).fill(role + "@funswim.test");
      await p.locator("input[type=password]").fill("secret123");
      await p
        .locator("form button[type=submit],form button.primary")
        .last()
        .click();
      await p.locator("aside nav").waitFor();
      assert.equal(await p.locator("aside nav button").count(), navs.length);
      const session = await (
        await ctx.request.get(base + "/api/auth/session")
      ).json();
      assert.equal(
        session.admin.role,
        {
          admin: "admin",
          pelatih: "coach",
          siswa: "student",
        }[role],
      );
      if (role !== "admin") await checkPayrollAccess(p, base, db);
      await p.getByLabel("Tema tampilan").selectOption("dark");
      await p.waitForFunction(() =>
        document.documentElement.classList.contains("dark"),
      );
      await p.getByLabel("Tema tampilan").selectOption("system");
      const header = p.locator(".topbar");
      const profile = header.getByRole("button", { name: "Menu profil" });
      const logoutDialog = p.getByRole("dialog", { name: "Keluar dari akun?" });
      const [crumb, theme, account] = await Promise.all([
        header.locator(".crumb").boundingBox(),
        header.getByLabel("Tema tampilan").boundingBox(),
        profile.boundingBox(),
      ]);
      assert.ok(
        crumb.x + crumb.width <= theme.x && theme.x + theme.width <= account.x,
        "Nama halaman di kiri, tema dan profil di kanan",
      );
      await profile.hover();
      await header.getByRole("button", { name: "Keluar", exact: true }).click();
      await logoutDialog.getByRole("button", { name: "Batal" }).click();
      await logoutDialog.waitFor({ state: "hidden" });
      assert.equal(
        (await (await ctx.request.get(base + "/api/auth/session")).json()).admin
          .id,
        session.admin.id,
      );
      await p.locator(".content h1").click();
      await profile.focus();
      await profile.press("Enter");
      await header
        .getByRole("button", { name: "Pengaturan akun", exact: true })
        .press("Enter");
      await p.getByLabel("Nama lengkap", { exact: true }).waitFor();
      await checkActionColors(
        p.locator(".account-access .toolbar button"),
        2,
        "pengaturan " + role,
      );
      for (const nav of navs) {
        await p
          .locator("aside nav button")
          .filter({ hasText: nav })
          .first()
          .click();
        await p.locator(".content h1").waitFor();
        await p.waitForFunction(
          () =>
            !document
              .querySelector(".content")
              ?.textContent.includes("Memuat data…"),
        );
        assert.equal(await p.locator(".content [role=alert]").count(), 0);
        await p.waitForFunction(() =>
          document.querySelector(
            ".content .panel, .content .service-card, .content .stats",
          ),
        );
        if (nav === "Katalog Layanan") await checkThumbnails(p, role, base);
        if (role === "siswa" && nav === "Beranda") {
          const student = p.getByLabel("Profil siswa", { exact: true });
          assert.equal(await student.locator("option").count(), 2);
          const { students } = await (await ctx.request.get(base + "/api/portal")).json();
          const alya = students.find((child) => child.name === "Alya Putri");
          const other = students.find((child) => child.id !== alya.id);
          await checkMemberCard(p, student, other);
          await checkMemberCard(p, student, alya);
          await p.getByRole("button", { name: "Absen sesi ini" }).click();
          await p.getByText("Absensi tercatat", { exact: true }).waitFor();
          await p.reload();
          await p
            .getByText("2 sesi tersisa", { exact: false })
            .first()
            .waitFor();
          await p
            .getByRole("button", { name: "Paket saya", exact: true })
            .click();
          await p.getByRole("button", { name: "Lihat riwayat paket" }).click();
          await p
            .getByRole("heading", { name: "Riwayat kehadiran · Alya Putri" })
            .waitFor();
          await p
            .getByRole("button", { name: /ekspor progres pdf/i })
            .waitFor();
          await student.selectOption(String(other.id));
          await p
            .getByRole("heading", { name: "Riwayat kehadiran · " + other.name })
            .waitFor();
          assert.equal(
            await p.getByRole("heading", { name: /Alya Putri/ }).count(),
            0,
          );
        }
        if (role === "admin" && nav === "Data Murid") {
          await checkEnrollment(p);
          await checkStudentImport(p, base, db);
        }
        if (role === "admin" && nav === "Keuangan") {
          await checkStatusCards(
            p,
            "Status pembayaran",
            { "Jatuh tempo": "Jatuh tempo" },
            "Lunas",
          );
          await checkBookingPayment(p, base);
          await checkPayroll(p, base, db);
          await checkInvoiceAmount(p, base);
        }
        if (role === "admin" && nav === "Jadwal & Sesi") {
          await p
            .getByRole("button", { name: "Rekap kehadiran", exact: true })
            .click();
          await checkStatusCards(
            p,
            "Status kehadiran",
            {
              Hadir: "present",
              Izin: "excused",
              Alpa: "absent",
              "Belum dicatat": "scheduled",
            },
            "moved",
          );
          await p.getByRole("button", { name: "Input Kehadiran" }).click();
          await p.getByRole("button", { name: "Buka daftar hadir" }).click();
          const detail = p.getByRole("dialog");
          await detail
            .getByRole("button", { name: "Laporan latihan", exact: true })
            .click();
          await detail.getByRole("heading", { name: "Daily Progress Report" }).waitFor();
          await detail.getByRole("combobox", { name: "Name", exact: true }).waitFor();
          await detail
            .getByRole("button", { name: "Peserta & absensi", exact: true })
            .click();
          await detail
            .getByRole("button", { name: "Tutup", exact: true })
            .click();
          await p
            .getByRole("button", { name: "Perkembangan murid", exact: true })
            .click();
          assert.equal(await p.locator(".month-grid").count(), 0);
          await p.reload();
          await p
            .getByRole("button", { name: "Perkembangan murid", pressed: true })
            .waitFor();
          await checkGroups(p, base, db);
        }
        if (role === "admin" && nav === "Keanggotaan") {
          const actions = p.locator(".row-actions").filter({ hasText: "Bekukan" });
          await checkActionColors(actions.first().locator("button"), 3, nav);
          await checkStatusCards(
            p,
            "Status keanggotaan",
            {
              Aktif: "Aktif",
              "Segera berakhir": "Segera berakhir",
              Kedaluwarsa: "Kedaluwarsa",
              "Sesi habis": "Sesi habis",
            },
            "Dibekukan",
          );
          await p.getByRole("button", { name: "Atur pengingat" }).click();
          await p.getByLabel("Kanal notifikasi").selectOption("whatsapp");
          await p.getByRole("button", { name: "Simpan pengingat" }).click();
          await p.getByText("Pengingat diperbarui.").waitFor();
        }
        if (role === "admin" && nav === "Dashboard") {
          assert.equal(
            await p
              .getByRole("button", {
                name: /^(Reset tampilan|Daftarkan murid)$/,
              })
              .count(),
            0,
          );
          await p.getByRole("button", { name: "Bulanan", exact: true }).click();
          assert.equal(await p.locator(".attendance-week > li").count(), 6);
          await p
            .getByRole("button", { name: "Mingguan", exact: true })
            .click();
          assert.equal(await p.locator(".attendance-week > li").count(), 7);
        }
        if (role === "admin" && nav === "Pengaturan") {
          // A dropped first request should recover without the user leaving settings.
          await p.route("**/api/users", (route) => route.abort("failed"), {
            times: 1,
          });
          await p
            .getByRole("button", { name: "Manajemen pengguna", exact: true })
            .click();
          for (const prefix of ["admin", "pelatih", "siswa"])
            await p
              .getByRole("cell", {
                name: prefix + "@funswim.test",
                exact: true,
              })
              .waitFor();
          await p
            .getByRole("button", { name: "Tambah pengguna", exact: true })
            .click();
          assert.deepEqual(
            await p.getByLabel("Peran").locator("option").allTextContents(),
            ["Admin", "Pelatih", "Siswa"],
          );
          await checkUserPasswordEdit(p, browser, base);
        }
        if (role === "pelatih" && nav === "Jadwal & Sesi") {
          const { lessons } = await (
            await ctx.request.get(base + "/api/portal")
          ).json();
          await p.getByRole("button", { name: "Kalender", exact: true }).click();
          await p.locator(".calendar-sessions button").first().click();
          await p.getByRole("button", { name: "Laporan latihan", exact: true }).click();
          await p.getByText("Daily Progress Report", { exact: true }).waitFor();
          await p.getByRole("button", { name: "Kembali ke jadwal" }).click();
          const session = lessons.find(
            (l) =>
              Date.parse(l.date + "T" + l.time + ":00+07:00") <= Date.now() &&
              l.bookings.some((b) => b.status === "present"),
          );
          await p
            .getByRole("button", { name: "Rekap kehadiran", exact: true })
            .click();
          await p
            .getByRole("button", { name: "Buka sesi", exact: true })
            .first()
            .click();
          await p.getByRole("group", { name: "Detail sesi" }).waitFor();
          await p.getByRole("button", { name: "Kembali ke jadwal" }).click();
          await p.goto(base + "/#lessons/" + session.id);
          await p
            .getByRole("button", { name: "Laporan latihan", exact: true })
            .click();
          const attendee = session.bookings.find((b) => b.status === "present");
          await p.getByRole("combobox", { name: "Name", exact: true })
            .selectOption(String(attendee.id));
          await p.getByLabel("Exercise", { exact: true }).fill("Materi uji sesi");
          await p.getByLabel("Result", { exact: true }).fill("Hasil evaluasi uji");
          await p
            .getByRole("button", { name: "Kehadiran", exact: true })
            .click();
          await p
            .getByRole("button", { name: "Laporan latihan", exact: true })
            .click();
          assert.equal(
            await p.getByLabel("Exercise", { exact: true }).inputValue(),
            "Materi uji sesi",
          );
          await p
            .getByRole("button", { name: "Simpan & publikasikan", exact: true })
            .click();
          await p.getByText("Laporan dipublikasikan.", { exact: true }).waitFor();
          const updated = await (
            await ctx.request.get(base + "/api/portal")
          ).json();
          const saved = updated.lessons.find((l) => l.id === session.id);
          assert.equal(saved.material, session.material);
          assert.equal(saved.notes, session.notes);
          const published = saved.bookings.find((b) => b.id === attendee.id);
          assert.equal(published.progress, "Hasil evaluasi uji");
          assert.deepEqual(published.evaluation, {
            ...attendee.evaluation,
            exercise: "Materi uji sesi",
          });
          assert.ok(published.reportedAt);
          assert.deepEqual(
            saved.bookings.map((b) => [b.id, b.status, b.pass.remaining]),
            session.bookings.map((b) => [b.id, b.status, b.pass.remaining]),
          );
          await p.getByRole("button", { name: "Kembali ke jadwal" }).click();
          await p
            .getByRole("button", { name: "Perkembangan murid", exact: true })
            .click();
          await p
            .getByRole("heading", { name: "Murid binaan", exact: true })
            .waitFor();
        }
      }
      if (role === "admin") await checkRosterRemoval(p, base, db);
      const mobileCtx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        hasTouch: true,
        storageState: await ctx.storageState(),
      });
      const mobile = await mobileCtx.newPage();
      mobile.on("pageerror", (e) => errors.push(e.message));
      await mobile.goto(p.url());
      await mobile.getByRole("button", { name: "Menu", exact: true }).tap();
      await mobile
        .locator("aside nav button")
        .filter({ hasText: navs[0] })
        .first()
        .tap();
      if (role === "siswa") {
        const card = mobile.locator(".member-card");
        await card.waitFor();
        assert.ok(
          await card.evaluate((node) => {
            const bounds = node.getBoundingClientRect();
            const range = document.createRange();
            range.selectNodeContents(node);
            return [...range.getClientRects()].every(
              (rect) => rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1,
            );
          }),
          "Isi kartu anggota terpotong pada layar seluler",
        );
      }
      assert.equal(
        await mobile.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
        true,
        "Dashboard melebar pada layar seluler",
      );
      await mobile
        .getByRole("button", { name: "Menu profil", exact: true })
        .tap();
      await mobile
        .locator(".topbar")
        .getByRole("button", { name: "Keluar", exact: true })
        .tap();
      await mobile
        .getByRole("dialog", { name: "Keluar dari akun?" })
        .getByRole("button", { name: "Keluar", exact: true })
        .tap();
      await mobile.locator('form input[type="password"]').waitFor();
      assert.equal(
        (await (await ctx.request.get(base + "/api/auth/session")).json())
          .admin,
        null,
      );
      assert.deepEqual(errors, []);
      console.log(role, navs.length, "halaman desktop dan menu seluler OK");
      await mobileCtx.close();
      await ctx.close();
    }
}).catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
