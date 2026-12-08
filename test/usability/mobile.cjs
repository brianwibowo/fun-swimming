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
      lines: text.getClientRects().length,
      scrollLeft: table.scrollLeft,
    };
  });
}

async function checkDrawer(page) {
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

async function inspectMobile(admin, pelatih, siswa) {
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
