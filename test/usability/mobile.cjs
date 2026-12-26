const assert = require("node:assert/strict");

// Measure before tapping; Playwright scrolls sideways automatically to reach its target.
async function tableAction(locator) {
  await locator.waitFor();
  return locator.evaluate((button) => {
    const box = button.getBoundingClientRect();
    const table = button.closest(".table-scroll");
    const bounds = table.getBoundingClientRect();
    const cell = button.closest("td").getBoundingClientRect();
    const text = document.createRange();
    text.selectNodeContents(button);
    return {
      fits:
        box.left >= Math.max(0, bounds.left) &&
        box.right <= Math.min(bounds.right, window.innerWidth, cell.right),
      width: Math.round(box.width),
      height: Math.round(box.height),
      underlined:
        getComputedStyle(button).textDecorationLine.includes("underline"),
      lines: text.getClientRects().length,
      scrollLeft: table.scrollLeft,
    };
  });
}

async function checkDrawer(page) {
  // Keyboard input and focus assertions must run in the active role's tab.
  await page.bringToFront();
  const toggle = page.getByRole("button", { name: "Menu", exact: true });
  await toggle.focus();
  await page.keyboard.press("Enter");
  const drawer = page.getByRole("dialog", { name: "Navigasi utama" });
  await drawer.waitFor();
  const nav = drawer.getByRole("navigation");
  assert.ok(
    await nav.evaluate((el) => el.contains(document.activeElement)),
    "Fokus awal harus masuk ke pilihan menu",
  );
  const count = await drawer.getByRole("button").count();
  for (const key of ["Tab", "Shift+Tab"]) {
    for (let i = 0; i <= count; i++) {
      await page.keyboard.press(key);
      assert.ok(
        await drawer.evaluate((el) => el.contains(document.activeElement)),
        key + " keluar dari menu",
      );
    }
  }
  await page.keyboard.press("Escape");
  await drawer.waitFor({ state: "hidden" });
  assert.equal(await toggle.getAttribute("aria-expanded"), "false");
  assert.ok(
    await toggle.evaluate((el) => el === document.activeElement),
    "Fokus harus kembali ke tombol Menu",
  );
}

async function checkDirectory(admin, label, nameSelector) {
  await admin.navigate(label);
  const { page } = admin;
  const table = page.locator(".table-scroll table").filter({
    has: page.locator(nameSelector),
  });
  await table.waitFor();
  for (const width of [360, 390, 768]) {
    await page.setViewportSize({ width, height: 844 });
    const result = await table.evaluate((table, selector) => {
      const wrap = table.closest(".table-scroll");
      const headers = [...table.tHead.rows[0].cells];
      const rows = [...table.tBodies[0].rows];
      const bounds = (cell) => cell.getBoundingClientRect();
      const aligned = () =>
        rows.every((row) =>
          headers.every((header, i) => {
            const a = bounds(header);
            const b = bounds(row.cells[i]);
            return Math.abs(a.x - b.x) < 1 && Math.abs(a.width - b.width) < 1;
          }),
        );
      // A name may wrap at a space. Its individual words must remain intact.
      const words = document.createRange();
      const names = [...table.querySelectorAll(selector)];
      const readable =
        names.length === rows.length &&
        names.every((name) => {
          const text = name.firstChild;
          for (const word of text.data.matchAll(/\S+/g)) {
            words.setStart(text, word.index);
            words.setEnd(text, word.index + word[0].length);
            if (words.getClientRects().length !== 1) return false;
          }
          return true;
        });
      const before = aligned();
      const overflow = wrap.scrollWidth > wrap.clientWidth;
      wrap.scrollLeft = wrap.scrollWidth;
      const end = bounds(headers.at(-1));
      const accessible =
        (!overflow || wrap.scrollLeft > 0) &&
        end.right <= bounds(wrap).right + 1 &&
        end.left >= bounds(headers[0]).right - 1;
      const after = aligned();
      wrap.scrollLeft = 0;
      return {
        readable,
        underlined: names.every((name) =>
          getComputedStyle(name).textDecorationLine.includes("underline"),
        ),
        aligned: before && after,
        accessible,
        overflow,
        pageFits: document.documentElement.scrollWidth <= innerWidth,
      };
    }, nameSelector);
    const scope = label + " pada " + width + " px";
    assert.ok(result.readable, scope + " memecah kata pada nama");
    assert.ok(
      result.underlined,
      scope + " harus menggarisbawahi nama yang bisa dibuka",
    );
    assert.ok(result.aligned, scope + " memiliki kolom yang tidak sejajar");
    assert.ok(result.accessible, scope + " menyembunyikan kolom terakhir");
    assert.ok(result.pageFits, scope + " membuat halaman melebar");
    if (width <= 390) assert.ok(result.overflow, scope + " memampatkan tabel");
    console.log(scope + " · nama, posisi kolom, dan gulir horizontal lulus.");
  }
}

async function inspectMobile(admin, pelatih, siswa) {
  await checkDirectory(admin, "Data Murid", ".student-cell b");
  await checkDirectory(admin, "Data Pelatih", "td:first-child button.link");
  await admin.navigate("Keuangan");
  await pelatih.navigate("Jadwal & Sesi");
  for (const width of [390, 320]) {
    for (const { page } of [admin, pelatih, siswa]) {
      await page.setViewportSize({ width, height: 844 });
      await checkDrawer(page);
      assert.ok(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    const invoiceButton = admin.page
      .getByRole("button", { name: /^INV-FSC-/ })
      .first();
    const invoice = await tableAction(invoiceButton);
    assert.ok(invoice.underlined, "Nomor invoice harus bergaris bawah");
    const amounts = await admin.page
      .locator(".stat .metric-amount")
      .evaluateAll((values) =>
        values.map((value) => {
          const text = document.createRange();
          text.selectNodeContents(value);
          return (
            text.getClientRects().length === 1 &&
            value.scrollWidth <= value.clientWidth
          );
        }),
      );
    assert.ok(
      amounts.length && amounts.every(Boolean),
      "Nominal keuangan terpotong pada " + width + " px",
    );
    assert.equal(
      invoice.lines,
      1,
      "Nomor invoice harus terbaca dalam satu baris",
    );
    assert.equal(invoice.scrollLeft, 0);
    assert.ok(
      invoice.fits,
      "Seluruh nomor invoice terlihat sebelum tabel digeser",
    );
    await invoiceButton.tap();
    const detail = admin.page.getByRole("dialog", {
      name: "Detail invoice",
      exact: true,
    });
    await detail.waitFor();
    await detail.getByRole("button", { name: "Tutup", exact: true }).tap();

    const open = pelatih.page
      .getByRole("button", { name: /^Buka sesi / })
      .first();
    const action = await tableAction(open);
    assert.ok(action.underlined, "Nama kelas harus bergaris bawah");
    assert.equal(action.scrollLeft, 0);
    assert.ok(
      action.fits,
      "Tombol masuk ke sesi terlihat sebelum tabel digeser",
    );
    await open.tap();
    await pelatih.page.getByRole("group", { name: "Detail sesi" }).waitFor();
    await pelatih.page.getByRole("button", { name: "Kembali ke jadwal" }).tap();
    console.log(
      width +
        " px · invoice satu baris (" +
        invoice.width +
        " × " +
        invoice.height +
        " px), nama kelas membuka sesi langsung, dan navigasi keyboard ketiga role lulus.",
    );
  }
}

module.exports = { inspectMobile };
