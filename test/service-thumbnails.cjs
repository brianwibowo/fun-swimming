const assert = require("node:assert/strict");
const sharp = require("sharp");

async function checkThumbnails(page, role, base) {
  const card = page.locator(".service-card").filter({
    has: page.getByRole("heading", { name: "Baby Swim", exact: true }),
  });
  const cover = card.getByRole("img", { name: "Baby Swim" });
  const endpoint = role === "admin" ? "desk" : "portal";
  const { plans } = await (await page.request.get(base + "/api/" + endpoint)).json();
  const plan = plans.find((p) => p.program === "Baby Swim");
  const url = base + "/api/plans/" + plan.id + "/thumbnail";
  const photo = {
    name: "cover.png",
    mimeType: "image/png",
    buffer: await sharp({
      create: { width: 60, height: 32, channels: 3, background: "#184080" },
    }).png().toBuffer(),
  };
  const upload = (file) => page.request.put(url, { multipart: { image: file } });
  if (role !== "admin") {
    await cover.waitFor();
    assert.equal(await card.locator('input[type="file"]').count(), 0);
    assert.equal((await upload(photo)).status(), 403);
    assert.equal((await page.request.delete(url, { data: {} })).status(), 403);
    return;
  }

  const input = card.locator('input[type="file"]');
  await card.locator('[aria-busy="false"]').waitFor();
  await input.setInputFiles(photo);
  await cover.waitFor();
  const first = await cover.getAttribute("src");
  assert.match(first, /^data:image\/webp;base64,/);
  assert.equal((await upload({ ...photo, buffer: Buffer.from("bukan gambar") })).status(), 400);
  assert.equal((await upload({ ...photo, buffer: Buffer.alloc(5242881) })).status(), 413);
  assert.equal((await (await page.request.get(url)).json()).image, first);

  await card.getByRole("button", { name: "Hapus gambar Baby Swim" }).click();
  await page.getByRole("dialog").getByRole("button", { name: "Hapus gambar" }).click();
  await cover.waitFor({ state: "detached" });
  assert.equal((await (await page.request.get(url)).json()).image, null);
  await input.setInputFiles({
    name: "cover.jpg",
    mimeType: "image/jpeg",
    buffer: await sharp(photo.buffer).jpeg().toBuffer(),
  });
  await cover.waitFor();
  const changed = page.waitForResponse((r) => r.url() === url && r.request().method() === "PUT");
  await input.setInputFiles({
    name: "cover.webp",
    mimeType: "image/webp",
    buffer: await sharp(photo.buffer).negate().webp().toBuffer(),
  });
  assert.ok((await changed).ok());
  await page.reload();
  const saved = await cover.getAttribute("src");
  assert.notEqual(saved, first);
  // All package variants within a service use the same thumbnail.
  await card.locator("summary").click();
  await card.getByRole("button", { name: "Booking layanan" }).last().click();
  const booking = page.getByRole("dialog", { name: "Booking layanan" });
  assert.equal(await booking.getByRole("img", { name: "Baby Swim" }).getAttribute("src"), saved);
  await booking.getByRole("button", { name: "Tutup", exact: true }).click();
}

module.exports = { checkThumbnails };
