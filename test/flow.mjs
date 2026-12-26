import assert from "node:assert/strict";
import { test } from "node:test";
import { spawn, execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as delay } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";

// Run against a disposable local schema. The parent database is never migrated or reset.
test(
  "Alur admin, debit per anak, koreksi, dan absensi serentak",
  { timeout: 60000 },
  async () => {
    const schema = "fsc_test_" + randomBytes(8).toString("hex");
    const dbUrl = new URL(process.env.DATABASE_URL);
    dbUrl.searchParams.set("schema", schema);
    const probe = createServer().listen(0, "127.0.0.1");
    await once(probe, "listening");
    const port = probe.address().port;
    await new Promise((resolve) => probe.close(resolve));
    const env = {
      ...process.env,
      NODE_ENV: "test",
      FSC_DEMO_PREVIEW: "true",
      HOST: "127.0.0.1",
      PORT: String(port),
      DATABASE_URL: dbUrl.href,
      ADMIN_EMAIL: "admin@funswim.test",
      ADMIN_PASSWORD: randomBytes(3).toString("hex"),
    };
    const db = new PrismaClient({ datasourceUrl: dbUrl.href });
    let child,
      cookie = "";
    async function call(
      path,
      method = "GET",
      body,
      expected = method === "POST" ? 201 : 200,
    ) {
      const res = await fetch("http://127.0.0.1:" + port + "/api/" + path, {
        method,
        headers: {
          "Content-Type": "application/json",
          Cookie: cookie,
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      });
      const data = await res.json();
      const context = method + " " + path + " " + JSON.stringify(data);
      if (Array.isArray(expected)) assert.ok(expected.includes(res.status), context);
      else assert.equal(res.status, expected, context);
      if (path === "auth/login" && res.ok)
        cookie = res.headers.get("set-cookie").split(";")[0];
      return data;
    }
    try {
      execFileSync("node_modules/.bin/prisma", ["migrate", "deploy"], {
        env,
        stdio: "pipe",
      });
      child = spawn(process.execPath, ["dist/api/main.js"], {
        env,
        stdio: "ignore",
      });
      for (let i = 0; i < 100; i++) {
        try {
          await call("desk", "GET", undefined, 401);
          break;
        } catch (err) {
          if (i === 99) throw err;
          await delay(80);
        }
      }
      await call(
        "auth/login",
        "POST",
        { email: "admin@funswim.test", password: "invalid" },
        401,
      );
      await call("auth/login", "POST", {
        email: "admin@funswim.test",
        password: env.ADMIN_PASSWORD,
      });
      const { plans } = await call("desk");
      const silver = plans.find((p) => p.program === "Privat Silver");
      const student = async (name) =>
        (
          await call("students", "POST", {
            kind: "child",
            name,
            phone: "081234567890",
            birthPlace: "Ungaran",
            birthDate: "2015-01-01",
            guardian: "Wali uji",
            address: "Alamat uji",
            answers: { speech: "Ya" },
          })
        ).id;
      await call("students", "POST", {
        kind: "adult",
        name: "Peserta uji",
        phone: "+6281234567800",
        birthPlace: "Ungaran",
        birthDate: "1980-01-01",
        answers: { doctor: "Tidak" },
      });
      const a = await student("Anak satu"),
        b = await student("Anak dua");
      const issue = (studentId) =>
        call("passes", "POST", {
          studentId,
          planId: silver.id,
          start: "2025-01-01",
        });
      const pa = await issue(a),
        pb = await issue(b);
      assert.equal(pa.end, "2025-02-04");
      const lesson = (date) =>
        call("lessons", "POST", {
          planId: silver.id,
          coach: "Pelatih uji",
          date,
          time: "08:00",
        });
      const l = await lesson("2025-01-03");
      const book = (l, p, expected) =>
        call(
          "lessons/" + l.id + "/bookings",
          "POST",
          { passId: p.id },
          expected,
        );
      const ba = await book(l, pa),
        bb = await book(l, pb);
      const bal = async (id) =>
        (await call("desk")).passes.find((p) => p.id === id).remaining;
      assert.equal(await bal(pa.id), 4);
      const mark = (l, entries, expected) =>
        call("lessons/" + l.id + "/attendance", "PUT", { entries }, expected);
      const entry = (b, version, status) => ({
        bookingId: b.id,
        version,
        status,
      });
      await mark(l, [entry(ba, 0, "present"), entry(bb, 0, "absent")]);
      await mark(l, [entry(ba, 0, "present"), entry(bb, 0, "absent")]);
      assert.equal(await bal(pa.id), 3);
      assert.equal(await bal(pb.id), 4);
      await mark(l, [entry(ba, 0, "excused")], 409);
      await mark(l, [entry(ba, 1, "moved")]);
      assert.equal(await bal(pa.id), 4);
      const detail = await call("students/" + a);
      assert.equal(detail.bookings[0].changes.length, 2);
      assert.equal(detail.bookings[0].changes[0].delta, 1);
      await book(await lesson("2025-02-05"), pa, 400);
      await call("plans/" + silver.id, "PUT", {
        ...silver,
        credits: 1,
        price: 123000,
      });
      const one = await issue(a);
      assert.equal(one.credits, 1);
      assert.equal(
        (await call("students/" + a)).passes.find((p) => p.id === pa.id)
          .credits,
        4,
      );
      const l2 = await lesson("2025-01-04"),
        l3 = await lesson("2025-01-05");
      const b2 = await book(l2, one),
        b3 = await book(l3, one);
      const results = await Promise.all(
        [
          [l2, b2],
          [l3, b3],
        ].map(([l, b]) =>
          fetch(
            "http://127.0.0.1:" + port + "/api/lessons/" + l.id + "/attendance",
            {
              method: "PUT",
              headers: { "content-type": "application/json", cookie },
              body: JSON.stringify({ entries: [entry(b, 0, "present")] }),
            },
          ).then((r) => r.status),
        ),
      );
      assert.deepEqual(results.sort(), [200, 409]);
      assert.equal(await bal(one.id), 0);
      // A failed debit cannot commit other participants' attendance in the same request.
      const pending = (await call("desk")).lessons.find(
        (l) =>
          [l2.id, l3.id].includes(l.id) && l.bookings[0].status === "scheduled",
      );
      assert.equal(
        (await db.pass.findUniqueOrThrow({ where: { id: pb.id } })).access,
        "expired",
      );
      await book(pending, pb, 409);
      await call("passes/" + pb.id + "/access", "PUT", {
        access: "active",
        end: "2099-02-01",
      });
      const peer = await book(pending, pb);
      await mark(
        pending,
        [entry(peer, 0, "present"), entry(pending.bookings[0], 0, "present")],
        409,
      );
      assert.equal(await bal(pb.id), 4);
      const settings = await call("settings", "PUT", {
        name: "Klub Uji",
        location: "Kolam Uji",
        reminderDays: 3,
        color: "#3344aa",
      });
      assert.equal(settings.name, "Klub Uji");
      let coach = await call("coaches", "POST", {
        name: "Pelatih Baru",
        qualification: "S.Pd.",
        license: "Level C",
        specialties: "Privat",
        active: true,
      });
      const program = await call("plans", "POST", {
        program: "Latihan uji",
        name: "Latihan 4 sesi",
        credits: 4,
        price: 100000,
        days: 35,
        capacity: 3,
        duration: 45,
        description: "Latihan air",
        enabled: true,
      });
      const schedule = (day) =>
        call("lessons", "POST", {
          planId: program.id,
          coach: coach.name,
          date: day,
          time: "09:00",
          groupName: "Grup A",
        });
      const day = (offset) => new Date(Date.now() + 7 * 3600000 + offset * 86400000)
        .toISOString().slice(0, 10);
      const first = await schedule(day(-2)),
        second = await schedule(day(-1));
      assert.equal(first.location, "Kolam Uji");
      assert.equal(first.duration, 45);
      await call(
        "lessons",
        "POST",
        {
          planId: program.id,
          coach: coach.name,
          date: first.date,
          time: "09:30",
        },
        409,
      );
      await call("lessons/" + second.id, "PUT", {
        coach: coach.name,
        date: second.date,
        time: "09:10",
        duration: 40,
        location: "Kolam B",
        groupName: "Grup A",
      });
      coach = await call("coaches/" + coach.id, "PUT", {
        ...coach,
        name: "Pelatih Senior",
      });
      assert.equal(
        (await call("desk")).lessons.find((l) => l.id === first.id).coach,
        coach.name,
      );
      const fields = {
        kind: "child",
        name: "Nama Diperbarui",
        phone: "081234567801",
        birthPlace: "Ungaran",
        birthDate: "2015-01-01",
        guardian: "Wali Uji",
        address: "Alamat Uji",
        answers: { speech: "Tidak" },
      };
      await call("students/" + a, "PUT", fields);
      assert.equal((await call("students/" + a)).answers.speech, "Tidak");
      const key = randomBytes(16).toString("hex");
      const { randomUUID } = await import("node:crypto");
      const request = {
        studentId: a,
        planId: program.id,
        start: first.date,
        bill: { amount: 85000, due: "2099-01-01" },
        requestKey: randomUUID(),
      };
      const issued = await call("passes", "POST", request);
      assert.equal((await call("passes", "POST", request)).id, issued.id);
      const invoice = (await call("desk")).invoices.find(
        (i) => i.passId === issued.id,
      );
      assert.equal(invoice.amount, 85000);
      const payment = {
        amount: 25000,
        date: first.date,
        method: "Transfer",
        reference: key,
        requestKey: randomUUID(),
      };
      const receipt = await call(
        "invoices/" + invoice.id + "/payments",
        "POST",
        payment,
      );
      assert.equal(
        (await call("invoices/" + invoice.id + "/payments", "POST", payment))
          .id,
        receipt.id,
      );
      await call(
        "invoices/" + invoice.id + "/payments",
        "POST",
        { ...payment, amount: 65000, requestKey: randomUUID() },
        409,
      );
      const payRemaining = () =>
        fetch(
          "http://127.0.0.1:" +
            port +
            "/api/invoices/" +
            invoice.id +
            "/payments",
          {
            method: "POST",
            headers: { cookie, "content-type": "application/json" },
            body: JSON.stringify({
              ...payment,
              amount: 60000,
              requestKey: randomUUID(),
            }),
          },
        ).then((r) => r.status);
      assert.deepEqual(
        (await Promise.all([payRemaining(), payRemaining()])).sort(),
        [201, 409],
      );
      await call(
        "invoices/" + invoice.id + "/cancel",
        "PUT",
        { reason: "Keliru" },
        409,
      );
      for (const p of (await call("desk")).invoices.find(
        (i) => i.id === invoice.id,
      ).payments)
        await call("payments/" + p.id + "/void", "PUT", {
          reason: "Koreksi uji",
        });
      await call("invoices/" + invoice.id + "/cancel", "PUT", {
        reason: "Ganti nominal",
      });
      const revised = await call("invoices", "POST", {
        passId: issued.id,
        amount: 75000,
        due: "2099-01-01",
      });
      assert.notEqual(revised.id, invoice.id);
      await call(
        "invoices",
        "POST",
        { passId: issued.id, amount: 75000, due: "2099-01-01" },
        409,
      );
      const session = await book(first, issued);
      await call("lessons/" + first.id + "/attendance", "PUT", {
        entries: [entry(session, 0, "present")],
        coachStatus: "present",
        previousCoachStatus: "scheduled",
      });
      const report = {
        version: 0,
        material: "Pernapasan",
        notes: "Latihan dasar",
        progress: [
          {
            bookingId: session.id,
            text: "Berani meniup gelembung.",
            evaluation: {
              exercise: "Pernapasan",
              breathing: 75,
              next: "Latih ritme",
            },
          },
        ],
      };
      for (const incomplete of [
        { bookingId: session.id, text: "Hanya hasil" },
        { bookingId: session.id, text: "", evaluation: { exercise: "Menyelam" } },
      ]) {
        await call("lessons/" + first.id + "/report", "PUT", {
          ...report, material: "", progress: [incomplete],
        }, 400);
      }
      const unpublished = await db.booking.findUniqueOrThrow({ where: { id: session.id } });
      assert.equal(unpublished.reportedAt, null);
      assert.equal(unpublished.createdBy, null);
      await call("lessons/" + first.id + "/report", "PUT", report);
      await call("lessons/" + first.id + "/report", "PUT", report, 409);
      assert.equal(
        (await call("students/" + a)).bookings.find((b) => b.id === session.id)
          .progress,
        report.progress[0].text,
      );
      const recordedReport = (await call("desk")).lessons
        .find((x) => x.id === first.id)
        .bookings.find((x) => x.id === session.id);
      assert.ok(recordedReport.reportedAt);
      assert.equal(recordedReport.evaluation.breathing, 75);
      const reserve = {
        requestKey: randomUUID(),
        planId: program.id,
        name: "Peserta booking",
        phone: "081234567800",
        guardian: "Wali",
        date: "2090-12-02",
        time: "08:00",
        location: "Kolam demo",
        notes: "",
        amount: 80000,
      };
      const [r1, r2] = await Promise.all([
        call("service-bookings", "POST", reserve),
        call("service-bookings", "POST", reserve),
      ]);
      assert.equal(r1.id, r2.id);
      const guest = (await call("desk")).invoices.find((x) => x.id === r1.id);
      assert.equal(guest.passId, null);
      assert.equal(guest.reservation.name, reserve.name);
      const enrolled = await call("invoices/" + r1.id + "/enroll", "POST", {
        studentId: a,
      });
      assert.equal(
        (await call("invoices/" + r1.id + "/enroll", "POST", { studentId: a }))
          .id,
        enrolled.id,
      );
      await call(
        "invoices/" + r1.id + "/enroll",
        "POST",
        { studentId: b },
        409,
      );
      const existing = await call("service-bookings", "POST", {
        ...reserve,
        requestKey: randomUUID(),
        studentId: b,
      });
      assert.ok(
        (await call("desk")).invoices.find((x) => x.id === existing.id).passId,
      );
      const transfer = { targetId: second.id, version: 1 };
      const movePath = "bookings/" + session.id + "/move";
      await call(movePath, "POST", transfer, 409);
      assert.equal(await bal(issued.id), 3);
      // A replacement must still be open. Make the edited session cover the
      // current WIB half-day so attendance can be recorded immediately.
      const hour = new Date(Date.now() + 7 * 3600000).getUTCHours();
      await call("lessons/" + second.id, "PUT", {
        coachId: coach.id,
        date: day(0),
        time: hour < 12 ? "00:00" : "12:00",
        duration: 720,
      });
      const moved = await call(
        "bookings/" + session.id + "/move",
        "POST",
        transfer,
      );
      assert.equal(
        (await call("bookings/" + session.id + "/move", "POST", transfer)).id,
        moved.id,
      );
      assert.equal(await bal(issued.id), 4);
      await mark(first, [entry(session, 2, "present")], 409);
      await mark(second, [entry(moved, 0, "present")]);
      assert.equal(await bal(issued.id), 3);
      await call("plans/" + program.id, "PUT", { ...program, enabled: false });
      await call(
        "passes",
        "POST",
        { studentId: a, planId: program.id, start: "2025-03-01" },
        409,
      );
      assert.equal(
        (await call("auth/session")).admin.email,
        "admin@funswim.test",
      );
      await call(
        "auth/login",
        "POST",
        { email: "wrong@funswim.test", password: env.ADMIN_PASSWORD },
        401,
      );
      const managerCookie = cookie;
      const staffPassword = randomBytes(3).toString("hex");
      await call(
        "users",
        "POST",
        { name: "Tes", email: "terlalupendek@funswim.test", password: "abcde" },
        400,
      );
      await call(
        "users",
        "POST",
        { name: "Tes", email: "bukan-email", password: staffPassword },
        400,
      );
      await call(
        "auth/login",
        "POST",
        { username: "admin", password: env.ADMIN_PASSWORD },
        401,
      );
      const staff = await call("users", "POST", {
        name: "Petugas Uji",
        email: "Staf01@funswim.test",
        password: staffPassword,
      });
      assert.equal(staff.email, "staf01@funswim.test");
      assert.deepEqual(Object.keys(staff).sort(), [
        "active",
        "coachId",
        "email",
        "id",
        "name",
        "role",
      ]);
      await call(
        "users",
        "POST",
        {
          name: "Duplikat",
          email: "STAF01@funswim.test",
          password: staffPassword,
        },
        409,
      );
      await call("users/1", "PUT", { name: "Root", active: false }, 400);
      cookie = "";
      await call("users", "GET", undefined, 401);
      await call("auth/login", "POST", {
        email: "staf01@funswim.test",
        password: staffPassword,
      });
      assert.equal((await call("auth/session")).admin.canManageUsers, true);
      await call("desk");
      await call("users", "GET");
      await call("users", "POST", {}, 400);
      await call("users/1", "PUT", {}, 400);
      await call("settings", "PUT", {}, 400);
      await call("auth/profile", "PUT", { id: 1, name: "Staf Renang" });
      assert.equal((await call("auth/session")).admin.name, "Staf Renang");
      const newStaffPass = "g" + randomBytes(3).toString("hex").slice(0, 5);
      await call("auth/password", "POST", {
        current: staffPassword,
        password: newStaffPass,
      });
      await call("desk", "GET", undefined, 401);
      await call("auth/login", "POST", {
        email: "staf01@funswim.test",
        password: newStaffPass,
      });
      const staffCookie = cookie;
      const password = randomBytes(22).toString("hex");
      const portalAccounts = [
        { role: "coach", email: "coach@funswim.test", binding: { coachId: coach.id } },
        { role: "student", email: "student@funswim.test", binding: { studentIds: [a] } },
        { role: "student", email: "family@funswim.test", binding: { studentIds: [a, b] } },
      ];
      for (const { role, email, binding } of portalAccounts)
        await call("users", "POST", { role, email, name: role, password, ...binding });
      await call("students/" + a, "DELETE", {}, 409);
      await call("coaches/" + coach.id, "DELETE", {}, 409);
      for (const invalid of [
        { role: "student", studentIds: [] },
        { role: "student", studentIds: [a, a] },
        { role: "guardian", studentIds: [a, b] },
      ])
        await call("users", "POST", {
          name: "test", email: "badbinding@funswim.test", password, ...invalid,
        }, 400);
      cookie = "";
      await call("auth/login", "POST", {
        email: "family@funswim.test",
        role: "admin",
        password,
      });
      assert.equal((await call("auth/session")).admin.role, "student");
      await call("desk", "GET", undefined, 403);
      const familyCookie = cookie;
      cookie = staffCookie;
      const futurePass = await call("passes", "POST", {
        studentId: a,
        planId: silver.id,
        start: "2090-01-01",
      });
      const otherPass = await call("passes", "POST", {
        studentId: b,
        planId: silver.id,
        start: "2090-01-01",
      });
      const future = await lesson("2090-01-05"),
        next = await lesson("2090-01-06");
      const booked = await book(future, futurePass),
        other = await book(future, otherPass);
      const users = await call("users");
      const family = users.find((u) => u.email === "family@funswim.test");
      const instructor = users.find((u) => u.email === "coach@funswim.test");
      const editAccount = (u, extra = {}, expected = 200) =>
        call("users/" + u.id, "PUT", { name: u.name, active: u.active, ...extra }, expected);
      await editAccount(users.find((u) => u.id === 1), { password }, 400);
      await editAccount(staff, { password }, 400);
      await editAccount(family, { password: "abcde" }, 400);
      await editAccount(family, { password: "" });
      assert.deepEqual(family.students.map((s) => s.studentId), [a, b]);
      await editAccount(instructor, { studentIds: [a] }, 400);
      await editAccount(family, { studentIds: [] }, 400);
      await editAccount(family, { studentIds: [a, 2147483647] }, 400);
      await editAccount(family, { previousStudentIds: [a, b], studentIds: [a] });
      await editAccount(family, { previousStudentIds: [a, b], studentIds: [a] });
      await editAccount(family, { previousStudentIds: [a, b], studentIds: [b] }, 409);
      const renamed = await editAccount(family, { name: "Keluarga Uji" });
      assert.deepEqual(renamed.students, [{ studentId: a }]);
      cookie = familyCookie;
      assert.equal((await call("auth/session")).admin.name, "Keluarga Uji");
      assert.deepEqual((await call("portal")).students.map((s) => s.id), [a]);
      await call("bookings/" + other.id + "/check-in", "POST", { version: 0 }, 404);
      cookie = staffCookie;
      await editAccount(renamed, { previousStudentIds: [a], studentIds: [a, b] });
      cookie = familyCookie;
      assert.deepEqual((await call("portal")).students.map((s) => s.id).sort(), [a, b]);
      cookie = staffCookie;
      await call("passes/" + futurePass.id + "/access", "PUT", {
        access: "frozen",
      });
      await book(next, futurePass, 409);
      assert.equal(
        (
          await call("passes/" + futurePass.id + "/access", "PUT", {
            access: "active",
          })
        ).remaining,
        futurePass.remaining,
      );
      for (const { role, email, binding } of portalAccounts) {
        cookie = "";
        await call("auth/login", "POST", {
          email,
          password,
        });
        assert.equal((await call("auth/session")).admin.role, role);
        await call("desk", "GET", undefined, 403);
        await call("users", "GET", undefined, 403);
        await editAccount(staff, { password }, 403);
        for (const path of ["students/" + a, "coaches/" + coach.id, "passes/" + pa.id]) {
          await call(path, "DELETE", {}, 403);
          await call(path + "/restore", "PUT", {}, 403);
        }
        await call("students/" + a, "GET", undefined, 403);
        await call(
          "passes/" + futurePass.id + "/access",
          "PUT",
          { access: "frozen" },
          403,
        );
        await call("service-bookings", "POST", reserve, 403);
        await call("bookings/" + booked.id + "/pass", "PUT", {
          passId: futurePass.id, version: 0,
        }, 403);
        const portal = await call("portal");
        if (role === "coach") {
          assert.ok(
            portal.lessons.length &&
              portal.lessons.every((l) => l.coach === coach.name),
          );
          await mark(first, []);
          await call("bookings/" + session.id + "/progress-history", "GET", undefined, 403);
          await mark(l, [], 403);
          await call("lessons/" + first.id + "/report", "PUT", {
            ...report,
            version: 1,
            progress: [],
          });
          await call("lessons/" + l.id + "/report", "PUT", report, 403);
        } else {
          assert.deepEqual(
            portal.students.map((s) => s.id).sort(),
            [...binding.studentIds].sort(),
          );
          const previous = portal.students.find((s) => s.id === a)
            .bookings.find((booking) => booking.id === session.id);
          assert.equal(previous.status, "moved");
          assert.equal(previous.lesson.material, "");
          assert.equal(previous.lesson.reportVersion, 0);
          assert.equal(previous.reportedAt, null);
          assert.equal(previous.progress, "");
          await mark(first, [], 403);
          if (!binding.studentIds.includes(b))
            await call("bookings/" + other.id + "/confirm", "POST", {}, 404);
          await call("bookings/" + booked.id + "/confirm", "POST");
        }
      }
      cookie = staffCookie;
      // Simulate the end of two sessions, one confirmed and one unconfirmed.
      await db.booking.updateMany({
        where: { id: { in: [booked.id, other.id] } },
        data: { confirmBy: new Date(Date.now() - 1000) },
      });
      const { PassAccess } = await import("../dist/api/pass-access.js");
      const worker = new PassAccess(db);
      await worker.sweep();
      await worker.sweep();
      assert.equal(
        (await db.booking.findUniqueOrThrow({ where: { id: other.id } }))
          .status,
        "absent",
      );
      assert.equal(
        (await db.booking.findUniqueOrThrow({ where: { id: booked.id } }))
          .status,
        "scheduled",
      );
      assert.equal(
        (await db.pass.findUniqueOrThrow({ where: { id: otherPass.id } }))
          .access,
        "expired",
      );
      assert.equal(await bal(otherPass.id), otherPass.remaining);
      await call("passes/" + otherPass.id + "/access", "PUT", {
        access: "active",
      });

      // Both family accounts point at the same child. Concurrent check-in is one attendance change.
      const today = new Intl.DateTimeFormat("sv-SE", {
        timeZone: "Asia/Jakarta",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());
      const tomorrow = new Date(Date.parse(today) + 86400000)
        .toISOString()
        .slice(0, 10);
      const familyPass = await call("passes", "POST", {
        studentId: a,
        planId: silver.id,
        start: today,
      });
      const tomorrowLesson = await lesson(tomorrow);
      const familyBooking = await book(tomorrowLesson, familyPass);
      const check = "bookings/" + familyBooking.id + "/check-in";
      const version = { version: 0 };
      await call(check, "POST", version, 403);
      cookie = "";
      await call("auth/login", "POST", {
        email: "coach@funswim.test",
        password,
      });
      await call(check, "POST", version, 403);
      cookie = "";
      await call("auth/login", "POST", {
        email: "student@funswim.test",
        password,
      });
      await call("bookings/" + other.id + "/check-in", "POST", version, 404);
      const childView = (await call("portal")).students[0];
      assert.equal(
        childView.bookings.find((b) => b.id === familyBooking.id).canCheckIn,
        true,
      );
      const pupilCookie = cookie;
      cookie = staffCookie;
      await call("passes/" + familyPass.id + "/access", "PUT", {
        access: "frozen",
      });
      cookie = pupilCookie;
      await call(check, "POST", version, 409);
      cookie = staffCookie;
      await call("passes/" + familyPass.id + "/access", "PUT", {
        access: "active",
      });
      cookie = pupilCookie;
      cookie = "";
      await call("auth/login", "POST", {
        email: "family@funswim.test",
        password,
      });
      const parentCookie = cookie;
      cookie = pupilCookie;
      const childCheck = call(check, "POST", version);
      cookie = parentCookie;
      await Promise.all([
        childCheck,
        call(check, "POST", version),
        call(check, "POST", version),
      ]);
      assert.equal(
        await db.change.count({ where: { bookingId: familyBooking.id } }),
        1,
      );
      assert.equal(
        (await db.pass.findUniqueOrThrow({ where: { id: familyPass.id } }))
          .remaining,
        familyPass.remaining - 1,
      );
      cookie = staffCookie;
      await mark(tomorrowLesson, [entry(familyBooking, 1, "scheduled")]);
      cookie = "";
      await call("auth/login", "POST", {
        email: "student@funswim.test",
        password,
      });
      await call(check, "POST", version, 409);
      cookie = staffCookie;

      const combined = await lesson("2025-01-09");
      const p1 = await issue(a),
        p2 = await issue(b);
      const c1 = await book(combined, p1),
        c2 = await book(combined, p2);
      const reportPath = "lessons/" + combined.id + "/report";
      const row = (booking, status, version = 0) => ({
        bookingId: booking.id,
        text: "",
        attendance: { status, version },
      });
      const form = {
        version: 0,
        material: "Meluncur",
        notes: "",
        progress: [row(c1, "present"), row(c2, "excused", 8)],
      };
      await call(reportPath, "PUT", form, 409);
      assert.equal(await bal(p1.id), p1.remaining);
      assert.equal(await db.change.count({ where: { bookingId: c1.id } }), 0);
      form.progress = [
        {
          ...row(c1, "present"),
          evaluation: { floating: 0 },
          text: "Latihan awal",
        },
        row(c2, "excused"),
      ];
      await call(reportPath, "PUT", form);
      assert.equal((await db.booking.findUniqueOrThrow({ where: { id: c2.id } })).createdBy, null);
      await call(reportPath, "PUT", form, 409);
      assert.equal(await bal(p1.id), p1.remaining - 1);
      assert.equal(await bal(p2.id), p2.remaining);
      assert.equal(
        (
          await db.swimEvaluation.findUniqueOrThrow({
            where: { bookingId: c1.id },
          })
        ).floating,
        0,
      );
      await assert.rejects(
        db.$executeRaw`UPDATE "SwimEvaluation" SET floating=110 WHERE "bookingId"=${c1.id}`,
        /23514/,
      );
      await call(reportPath, "PUT", {
        ...form,
        version: 1,
        progress: [row(c1, "absent", 1)],
      });
      assert.equal(await bal(p1.id), p1.remaining);
      assert.equal(
        (await db.pass.findUniqueOrThrow({ where: { id: p1.id } })).access,
        "expired",
      );
      assert.equal(
        await db.swimEvaluation.count({ where: { bookingId: c1.id } }),
        0,
      );
      await assert.rejects(
        db.$executeRaw`UPDATE "Booking" SET "passId"=${p2.id} WHERE id=${c1.id}`,
        /23503/,
      );
      await assert.rejects(
        db.$executeRaw`UPDATE "Booking" SET charged=true WHERE id=${c1.id}`,
        /23514/,
      );
      await assert.rejects(
        db.$executeRaw`UPDATE "Pass" SET remaining=-1 WHERE id=${p2.id}`,
        /23514/,
      );
      await assert.rejects(
        db.$executeRaw`DELETE FROM "AdminAccount" WHERE id=1`,
        /P0001/,
      );
      await call("settings/reminders", "PUT", {
        reminderDays: 3,
        reminderChannel: "email",
      });
      assert.equal((await call("desk")).settings.reminderChannel, "email");
      await call(
        "settings/reminders",
        "PUT",
        { reminderDays: 3, reminderChannel: "invalid" },
        400,
      );
      assert.equal(
        await db.serviceReservation.count({ where: { planId: program.id } }),
        2,
      );

      const recovery = (...args) =>
        execFileSync(process.execPath, ["dist/api/recover.js", ...args], {
          env,
          encoding: "utf8",
        })
          .trim()
          .split(": ")
          .pop();
      // Only the edited account loses its sessions and outstanding recovery code.
      const familyCode = recovery(family.email);
      const resetPassword = randomBytes(24).toString("base64url");
      const updated = await editAccount(renamed, { password: resetPassword });
      assert.deepEqual(updated, { ...family, name: renamed.name });
      assert.equal((await call("auth/session")).admin.id, staff.id);
      for (const sessionCookie of [familyCookie, parentCookie]) {
        cookie = sessionCookie;
        await call("portal", "GET", undefined, 401);
      }
      await call(
        "auth/recover",
        "POST",
        { email: family.email, code: familyCode, password },
        400,
      );
      await call("auth/login", "POST", { email: family.email, password }, 401);
      await call("auth/login", "POST", {
        email: family.email,
        password: resetPassword,
      });
      assert.equal((await call("auth/session")).admin.id, family.id);

      cookie = managerCookie;
      assert.equal((await call("auth/session")).admin.name, "Admin FSC");
      assert.equal((await call("users")).length, 5);
      await call("users/" + staff.id, "PUT", {
        name: "Staf Renang",
        active: false,
      });
      cookie = staffCookie;
      await call("desk", "GET", undefined, 401);
      await call(
        "auth/login",
        "POST",
        { email: "staf01@funswim.test", password: newStaffPass },
        401,
      );
      cookie = managerCookie;
      await call("users/" + staff.id, "PUT", {
        name: "Staf Renang",
        active: true,
      });
      cookie = staffCookie;
      await call("desk", "GET", undefined, 401);
      await call("auth/login", "POST", {
        email: "staf01@funswim.test",
        password: newStaffPass,
      });
      const staffCode = recovery(staff.email);
      await call("auth/recover", "POST", {
        email: "staf01@funswim.test",
        code: staffCode,
        password: staffPassword,
      });
      await call("desk", "GET", undefined, 401);
      cookie = managerCookie;
      const oldCookie = cookie;
      const changedPassword = randomBytes(24).toString("base64url");
      await call(
        "auth/password",
        "POST",
        { current: "incorrect", password: changedPassword },
        400,
      );
      await call("auth/password", "POST", {
        current: env.ADMIN_PASSWORD,
        password: changedPassword,
      });
      await call("desk", "GET", undefined, 401);
      assert.equal((await call("auth/session")).admin, null);
      await call(
        "auth/login",
        "POST",
        { email: "admin@funswim.test", password: env.ADMIN_PASSWORD },
        401,
      );
      await call("auth/login", "POST", {
        email: "Admin@funswim.test",
        password: changedPassword,
      });
      assert.notEqual(cookie, oldCookie);
      const expiredCode = recovery();
      await db.adminAccount.update({
        where: { id: 1 },
        data: { recoveryUntil: new Date(0) },
      });
      await call(
        "auth/recover",
        "POST",
        {
          email: "admin@funswim.test",
          code: expiredCode,
          password: changedPassword,
        },
        400,
      );
      const code = recovery(),
        recoveredPassword = randomBytes(24).toString("base64url");
      await call(
        "auth/recover",
        "POST",
        {
          email: "admin@funswim.test",
          code: expiredCode,
          password: recoveredPassword,
        },
        400,
      );
      await call("auth/recover", "POST", {
        email: "admin@funswim.test",
        code,
        password: recoveredPassword,
      });
      await call(
        "auth/recover",
        "POST",
        { email: "admin@funswim.test", code, password: changedPassword },
        400,
      );
      await call("desk", "GET", undefined, 401);
      await call(
        "auth/login",
        "POST",
        { email: "admin@funswim.test", password: changedPassword },
        401,
      );
      await call("auth/login", "POST", {
        email: "admin@funswim.test",
        password: recoveredPassword,
      });
      await db.adminSession.updateMany({ data: { expiresAt: new Date(0) } });
      await call("desk", "GET", undefined, 401);
      await call("auth/login", "POST", {
        email: "admin@funswim.test",
        password: recoveredPassword,
      });
      await checkRemoval({ call, student, silver, randomUUID });
      await checkScheduling({ call, db, student, planId: silver.id, day });
      await call("auth/logout", "POST", {});
      await call("desk", "GET", undefined, 401);
    } finally {
      if (child && child.exitCode === null) {
        const stopped = once(child, "exit");
        child.kill();
        await stopped;
      }
      await db.$executeRawUnsafe(
        'DROP SCHEMA IF EXISTS "' + schema + '" CASCADE',
      );
      await db.$disconnect();
    }
  },
);

async function checkScheduling({ call, db, student, planId, day }) {
  const pupil = await student("Cek jadwal");
  const other = await student("Anggota lain");
  const issue = (studentId = pupil) =>
    call("passes", "POST", { planId, studentId, start: day(-2) });
  const first = await issue(), next = await issue(), unrelated = await issue(other);
  assert.equal(first.remaining, 1);
  const fields = { planId, date: day(2), duration: 60 };
  const session = (time) => call("lessons", "POST", { ...fields, time });
  const assign = (lesson, pass, expected) => call(
    "lessons/" + lesson.id + "/bookings", "POST", { passId: pass.id }, expected,
  );
  const left = await session("08:00"), right = await session("08:45");
  const [a, b] = await Promise.all([
    assign(left, first, [201, 409]),
    assign(right, next, [201, 409]),
  ]);
  assert.deepEqual([a.statusCode ?? 201, b.statusCode ?? 201].sort(), [201, 409]);
  const winner = a.id ? a : b;
  const used = a.id ? first : next;
  const free = a.id ? next : first;
  const blocked = a.id ? right : left;
  await assign(blocked, free, 409);
  const edge = await session(a.id ? "09:00" : "09:45");
  await assign(edge, used, 409);
  const adjacent = await assign(edge, free);
  await call("lessons/" + edge.id, "PUT", { ...fields, time: "08:35" }, 409);
  const move = { targetId: blocked.id, version: 0 };
  await call("bookings/" + adjacent.id + "/move", "POST", move, 409);
  const swap = (id, pass, version, expected) => call(
    "bookings/" + id + "/pass", "PUT", { passId: pass.id, version }, expected,
  );
  await swap(winner.id, unrelated, 0, 400);
  await swap(winner.id, free, 0, 409);
  const replacement = await issue();
  const group = await call("groups", "POST", {
    name: "Uji serentak", location: "Kolam",
    program: replacement.program, studentIds: [other, pupil],
  });
  const count = await db.lesson.count();
  await call("lessons", "POST", {
    ...fields, groupId: group.id, time: "08:30", memberPassIds: [unrelated.id, replacement.id],
  }, 409);
  await call("lessons", "POST", {
    ...fields, time: "08:30", singlePassId: replacement.id,
  }, 409);
  assert.equal(await db.lesson.count(), count);

  // Existing data can contain a confirmed class linked to a depleted pass.
  await db.pass.update({ where: { id: used.id }, data: { remaining: 0 } });
  const confirm = "bookings/" + winner.id + "/confirm";
  await call(confirm, "POST", {}, 409);
  await swap(winner.id, replacement, 1, 409);
  const fixed = await swap(winner.id, replacement, 0);
  assert.equal(fixed.passId, replacement.id);
  assert.equal(fixed.version, 1);
  const edit = "lessons/" + fixed.lessonId;
  await call(edit, "PUT", { ...fields, date: day(-1), time: "12:00" }, 409);
  await call(edit, "PUT", { ...fields, time: "06:00" });
  await call(confirm, "POST");
  await call(confirm, "POST");
  assert.equal((await db.pass.findUniqueOrThrow({ where: { id: replacement.id } })).remaining, 1);

  // Distinct, non-overlapping classes still compete for the last credit.
  const last = await issue();
  const race = await Promise.all(["12:00", "13:00"].map((time) =>
    call("lessons", "POST", { ...fields, time, singlePassId: last.id }, [201, 409]),
  ));
  assert.deepEqual(race.map((r) => r.statusCode ?? 201).sort(), [201, 409]);
  assert.equal(await db.booking.count({ where: { passId: last.id } }), 1);
  assert.equal(await db.lesson.count(), count + 1);

  // Legacy overlaps on separate passes cannot debit twice, even simultaneously.
  const old = await Promise.all(["15:00", "15:30"].map(async (time) => {
    const pass = await issue();
    const lesson = await call("lessons", "POST", { ...fields, time, date: day(-1) });
    return db.booking.create({ data: {
      lessonId: lesson.id, studentId: pupil, passId: pass.id,
    } });
  }));
  const attend = (booking) => call("lessons/" + booking.lessonId + "/attendance", "PUT", {
    entries: [{ bookingId: booking.id, status: "present", version: 0 }],
  }, [200, 409]);
  const results = await Promise.all(old.map(attend));
  assert.deepEqual(results.map((r) => r.statusCode ?? 200).sort(), [200, 409]);
  const charges = await db.change.count({
    where: { bookingId: { in: old.map((o) => o.id) }, delta: -1 },
  });
  assert.equal(charges, 1);
}

async function checkRemoval({ call, student, silver, randomUUID }) {
  const remove = (path, expected = 200) => call(path, "DELETE", {}, expected);
  const restore = (path, expected = 200) => call(path + "/restore", "PUT", {}, expected);
  const find = (rows, id) => rows.find((row) => row.id === id);
  const studentId = await student("Uji pemulihan");
  const coachFields = {
    name: "Pelatih pemulihan", qualification: "", license: "", specialties: "", active: true,
  };
  const { id: coachId } = await call("coaches", "POST", coachFields);
  const planId = silver.id;
  const bill = { amount: 25000, due: "2099-01-01" };
  const pass = { studentId, planId, start: "2025-01-01" };
  const paid = await call("passes", "POST", { ...pass, bill });
  const future = await call("passes", "POST", { ...pass, start: "2090-02-01" });
  const { id: invoiceId } = (await call("desk")).invoices.find((i) => i.passId === paid.id);
  await call("invoices/" + invoiceId + "/payments", "POST", {
    amount: bill.amount, date: pass.start, method: "Tunai", reference: "Uji", requestKey: randomUUID(),
  });
  const schedule = { coachId, planId, time: "10:30", date: "2090-02-02" };
  const previous = await call("lessons", "POST", { ...schedule, date: pass.start });
  const booking = await call("lessons/" + previous.id + "/bookings", "POST", { passId: paid.id });
  await call("lessons/" + previous.id + "/attendance", "PUT", {
    entries: [{ bookingId: booking.id, status: "present", version: 0 }],
  });
  const before = await call("desk");
  const coachPath = "coaches/" + coachId;
  const studentPath = "students/" + studentId;
  const passPath = "passes/" + paid.id;
  assert.equal((await remove(coachPath)).id, coachId);
  assert.equal((await remove(passPath)).id, paid.id);
  await call("lessons", "POST", schedule, 409);
  await call("invoices", "POST", { ...bill, passId: paid.id }, 409);
  assert.equal((await remove(studentPath)).id, studentId);
  await call("passes", "POST", pass, 409);
  await restore(passPath, 409);
  const gone = await call("desk");
  for (const [type, id] of [["students", studentId], ["coaches", coachId], ["passes", paid.id]]) {
    assert.equal(find(gone[type], id), undefined);
    assert.ok(find(gone.removed[type], id).removedAt);
  }
  assert.equal(find(gone.passes, future.id), undefined);
  assert.equal(find(gone.removed.passes, future.id).removedAt, null);
  assert.deepEqual(find(gone.invoices, invoiceId), find(before.invoices, invoiceId));
  const previousLesson = structuredClone(find(before.lessons, previous.id));
  previousLesson.bookings[0].student.removedAt = find(gone.removed.students, studentId).removedAt;
  previousLesson.bookings[0].pass.removedAt = find(gone.removed.passes, paid.id).removedAt;
  assert.deepEqual(find(gone.lessons, previous.id), previousLesson);

  assert.equal((await restore(studentPath)).id, studentId);
  const returned = await call("desk");
  assert.ok(find(returned.students, studentId));
  assert.ok(find(returned.passes, future.id));
  assert.equal(find(returned.passes, paid.id), undefined);
  assert.equal((await restore(passPath)).id, paid.id);
  assert.equal((await restore(coachPath)).id, coachId);
  assert.deepEqual(find((await call("desk")).passes, paid.id), find(before.passes, paid.id));
  await call(coachPath, "PUT", { ...coachFields, active: false });
  await remove(coachPath);
  await restore(coachPath);
  assert.equal(find((await call("desk")).coaches, coachId).active, false);
  await call(coachPath, "PUT", coachFields);

  const reservation = await call("service-bookings", "POST", {
    ...schedule, name: "Cek jadwal pelatih", phone: "081234567890", guardian: "",
    location: "Kolam", notes: "", amount: 25000, requestKey: randomUUID(),
  });
  await remove(coachPath, 409);
  await call("invoices/" + reservation.id + "/cancel", "PUT", { reason: "Pesanan dibatalkan" });
  await remove(coachPath);
  await restore(coachPath);

  const group = {
    name: "Grup pemulihan", location: "Kolam", program: silver.program, coachId, studentIds: [studentId],
  };
  const created = await call("groups", "POST", group);
  await remove(studentPath, 409);
  await remove(coachPath, 409);
  await call("groups/" + created.id, "PUT", {
    ...group, version: created.version, coachId: null, studentIds: [],
  });
  const next = await call("lessons", "POST", schedule);
  await call("lessons/" + next.id + "/bookings", "POST", { passId: future.id });
  await remove("passes/" + future.id, 409);
  await remove(studentPath, 409);
  await remove(coachPath, 409);
}
