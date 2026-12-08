const { chromium } = require("playwright");
const { execFileSync, spawn } = require("node:child_process");
const { once } = require("node:events");
const { PrismaClient } = require("@prisma/client");

async function freePort() {
  const probe = require("node:net").createServer().listen(0, "127.0.0.1");
  await once(probe, "listening");
  const port = String(probe.address().port);
  await new Promise((resolve) => probe.close(resolve));
  return port;
}

async function withBrowserApp(
  { demoPreview = false, verifySeed = false },
  run,
) {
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
    FSC_DEMO_PREVIEW: String(demoPreview),
  };
  const db = new PrismaClient({ datasourceUrl: url.href });
  const procs = [];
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
    for (let i = 0; i < (verifySeed ? 2 : 1); i++)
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
    let ready = false;
    for (let i = 0; i < 100; i++) {
      try {
        if ((await fetch(base + "/api/auth/session")).ok) {
          ready = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 200));
    }
    if (!ready) throw Error("API uji tidak siap.");
    browser = await chromium.launch({
      channel: process.env.PLAYWRIGHT_CHANNEL || undefined,
    });
    await run({ browser, base, db });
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
}

module.exports = { withBrowserApp };
