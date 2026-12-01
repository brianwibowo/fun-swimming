const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const { PrismaClient } = require("@prisma/client");
const url = new URL(process.env.DATABASE_URL);
const schema =
  "fsc_browser_" + require("node:crypto").randomBytes(7).toString("hex");
url.searchParams.set("schema", schema);
const env = {
  ...process.env,
  DATABASE_URL: url.href,
  ADMIN_EMAIL: "admin@funswim.test",
  ADMIN_PASSWORD: "secret123",
  HOST: "127.0.0.1",
  NODE_ENV: "test",
  FSC_DEMO_PREVIEW: "true",
};
const db = new PrismaClient({ datasourceUrl: url.href });
const procs = [];
async function freePort() {
  const probe = require("node:net").createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = String(probe.address().port);
  await new Promise((resolve) => probe.close(resolve));
  return port;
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
(async () => {
  let browser;
  try {
    env.PORT = await freePort();
    env.FSC_API_ORIGIN = "http://127.0.0.1:" + env.PORT;
    let webPort = await freePort();
    while (webPort === env.PORT) webPort = await freePort();
    const base = "http://127.0.0.1:" + webPort;
    execFileSync("node_modules/.bin/prisma", ["migrate", "deploy"], {
      env,
      stdio: "pipe",
    });
    for (let i = 0; i < 2; i++)
      console.log(
        execFileSync("node", ["scripts/seed-demo.mjs"], {
          env,
          encoding: "utf8",
        }).trim(),
      );
    procs.push(
      spawn("node", ["dist/api/main.js"], { env, stdio: "ignore" }),
      spawn(
        "node_modules/.bin/vite",
        ["web", "--host", "127.0.0.1", "--port", webPort, "--strictPort"],
        { env, stdio: "ignore" },
      ),
    );
    for (let i = 0; i < 50; i++) {
      try {
        if ((await fetch(base + "/api/auth/session")).ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    browser = await chromium.launch({
      channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    });
    for (const [role, navs] of Object.entries({
      admin: [
        "Dashboard",
        "Data Murid",
        "Data Pelatih",
        "Kelas & Jadwal",
        "Kehadiran",
        "Report & Progress",
        "Katalog Layanan",
        "Keuangan",
        "Keanggotaan",
        "Pengaturan",
      ],
      pelatih: [
        "Dashboard",
        "Kelas & Jadwal",
        "Kehadiran",
        "Report & Progress",
      ],
      siswa: ["Dashboard", "Program Saya", "Katalog Layanan"],
      wali: ["Dashboard", "Program Saya", "Katalog Layanan"],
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
          wali: "guardian",
        }[role],
      );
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
      assert.ok(crumb.x + crumb.width <= theme.x && theme.x + theme.width <= account.x,
        "Nama halaman di kiri, tema dan profil di kanan");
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
        if (role === "siswa" && nav === "Dashboard") {
          await p.getByRole("button", { name: "Absen sesi ini" }).click();
          await p.getByText("Absensi tercatat", { exact: true }).waitFor();
          await p.reload();
          await p
            .getByText("2 sesi tersisa", { exact: false })
            .first()
            .waitFor();
        }
        if (role === "admin" && nav === "Keuangan") {
          await checkStatusCards(
            p,
            "Status pembayaran",
            { "Jatuh tempo": "Jatuh tempo" },
            "Lunas",
          );
          await p.getByRole("button", { name: "Tambah transaksi" }).click();
          await p.getByRole("button", { name: "Lanjut ke pembayaran" }).click();
          await p.getByLabel("Nominal diterima (Rp)").fill("1000");
          await p
            .getByLabel("Referensi pembayaran (opsional)")
            .fill("Pembayaran uji browser");
          await p.getByRole("button", { name: "Simpan pembayaran" }).click();
          await p
            .getByText("Pembayaran uji browser", { exact: false })
            .first()
            .waitFor();
          await p.getByRole("button", { name: "Tutup", exact: true }).click();
        }
        if (nav === "Kehadiran") {
          if (role === "admin") {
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
          }
          await p.getByRole("button", { name: "Input Kehadiran" }).click();
          await p.getByLabel("Pilih sesi latihan").waitFor();
          await p.getByRole("button", { name: "Buka daftar hadir" }).click();
          if (role === "admin")
            await p.getByRole("button", { name: "Tutup", exact: true }).click();
          else
            await p
              .getByRole("button", { name: "Kembali", exact: true })
              .click();
        }
        if (role === "admin" && nav === "Keanggotaan") {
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
              .getByRole("button", { name: /^(Reset tampilan|Daftarkan murid)$/ })
              .count(),
            0,
          );
          await p.getByRole("button", { name: "Bulanan", exact: true }).click();
          assert.equal(await p.locator(".attendance-week > li").count(), 6);
          await p.getByRole("button", { name: "Mingguan", exact: true }).click();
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
          for (const prefix of ["admin", "pelatih", "siswa", "wali"])
            await p
              .getByRole("cell", {
                name: prefix + "@funswim.test",
                exact: true,
              })
              .waitFor();
        }
        if (role === "pelatih" && nav === "Report & Progress") {
          await p
            .getByRole("button", { name: "Edit report", exact: true })
            .first()
            .click();
          await p.getByLabel("Kehadiran murid").waitFor();
          await p
            .getByRole("button", { name: "Simpan Daily Progress Report" })
            .click();
          await p.getByText("Laporan tersimpan.").waitFor();
        }
      }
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
        .filter({ hasText: "Dashboard" })
        .first()
        .tap();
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
  } finally {
    if (browser) await browser.close();
    await Promise.all(
      procs
        .filter((p) => p.exitCode === null)
        .map(async (p) => {
          const done = once(p, "exit");
          p.kill();
          await done;
        }),
    );
    await db.$executeRawUnsafe(
      'DROP SCHEMA IF EXISTS "' + schema + '" CASCADE',
    );
    await db.$disconnect();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
