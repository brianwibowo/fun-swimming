// Populate the local preview. All writes commit together.
import { hashPassword } from "../dist/api/password.js";
import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";

const url = new URL(process.env.DATABASE_URL);
assert(
  ["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) &&
    process.env.NODE_ENV !== "production",
  "Gunakan database pratinjau lokal.",
);
const db = new PrismaClient();
const today = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Jakarta",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
}).format(new Date());
function day(offset) {
  const d = new Date(today + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}
const when = (date, time) => new Date(date + "T" + time + ":00+07:00");
const tag = "fsc-demo-v2:";
const location = "Kolam Renang Singampon";
const coachNames = [
  "Maya Anggraeni",
  "Eko Qobul Muchlis",
  "Rifki Hardyanto",
  "Dina Firda Maula",
  "Ibnu Azhamil Umam",
  "Sandy Bagas Woro",
  "Farah Aulia Hasna",
  "Anggit Muthia Izzati",
  "Fawwaz Haibah Chambar",
  "Tesalonika Elga Rahaya",
  "Emilia Putri Wardani",
  "Alfio Valentino Pratama",
  "Nurin Sharvina",
];
const featured = [
  ["Alya Putri", "Grup Anak"],
  ["Raka Pratama", "Privat Gold"],
  ["Nadia Safira", "Grup Anak"],
  ["Bima Ardiansyah", "Grup Dewasa"],
  ["Keisha Anindya", "Privat Silver"],
  ["Daffa Ramadhan", "Grup Anak"],
  ["Nara Maharani", "Privat Gold"],
  ["Faris Alvaro", "Grup Dewasa"],
];
const firstNames =
  "Aditya Alina Anisa Arga Arini Bagas Bayu Citra Damar Dara Farhan Galih Hana Ilham Indah Kirana Laras Nabila Naufal Radit Ratih Salsa Sekar Sinta Tania Wira".split(
    " ",
  );
const lastNames =
  "Adinata Anggraini Fadilah Hartanto Kurnia Lestari Mahendra Nugraha Prameswari Saputra Utami Wicaksana".split(
    " ",
  );
const roster = [...featured];
for (const [program, count] of [
  ["Privat", 120],
  ["Grup Anak", 66],
  ["Grup Dewasa", 27],
]) {
  for (let i = 0; i < count; i++) {
    const n = roster.length - featured.length;
    roster.push([
      firstNames[n % firstNames.length] +
        " " +
        lastNames[Math.floor(n / firstNames.length)],
      program === "Privat"
        ? ["Privat Gold", "Privat Silver", "Privat Bronze"][i % 3]
        : program,
    ]);
  }
}
const report = {
  exercise: "Adaptasi air dan pernapasan",
  breathing: 80,
  floating: 60,
  movement: 45,
  next: "Latih koordinasi tendangan dan meluncur dengan papan.",
};
async function populate(tx) {
  await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('fsc-local-demo-v2'))::text`;
  if (await tx.pass.findUnique({ where: { requestKey: tag + "member-1" } }))
    return "Data demo sudah terpasang.";
  const accounts = await tx.adminAccount.findMany({
    where: {
      email: {
        in: ["siswa@funswim.test", "pelatih@funswim.test"],
      },
    },
    include: { students: { include: { student: true } }, coach: true },
  });
  if (!accounts.length) {
    const coach = await tx.coach.create({ data: { name: "Pelatih Demo" } });
    const student = await tx.student.create({
      data: {
        name: "Siswa Demo",
        kind: "child",
        birthPlace: "Ungaran",
        birthDate: "2016-01-15",
        guardian: "Wali Demo",
        answers: {},
        contact: { create: { phone: "620000010000" } },
      },
    });
    for (const [role, email, name] of [
      ["coach", "pelatih@funswim.test", coach.name],
      ["student", "siswa@funswim.test", student.name],
    ]) {
      accounts.push(
        await tx.adminAccount.create({
          data: {
            role,
            email,
            name,
            passwordHash: await hashPassword("secret123"),
            ...(role === "coach"
              ? { coachId: coach.id }
              : { students: { create: { studentId: student.id } } }),
          },
          include: { students: { include: { student: true } }, coach: true },
        }),
      );
    }
  }
  const role = (r) => accounts.find((a) => a.role === r);
  const student = role("student")?.students[0]?.student,
    coach = role("coach")?.coach;
  assert(
    student?.name === "Siswa Demo" &&
      coach?.name === "Pelatih Demo",
    "Profil demo awal tidak ditemukan.",
  );
  await tx.clubSettings.update({
    where: { id: 1 },
    data: { color: "#2459ce" },
  });
  const plans = await tx.plan.findMany({
    where: { enabled: true, credits: 4 },
    orderBy: { id: "asc" },
  });
  const planFor = (program) => {
    const plan = plans.find((p) => p.program === program);
    assert(plan, "Paket tidak ditemukan: " + program);
    return plan;
  };
  await tx.coach.update({
    where: { id: coach.id },
    data: {
      name: coachNames[0],
      qualification: "S.Pd., MC.C.HydroT, AIFO-FIT",
      specialties: "Hydrotherapy, Grup Anak",
    },
  });
  const degrees = ["S.Pd.", "S.Or.", "S.Pd., M.Pd.", "S.Pd.", "S.Pd., M.Pd."];
  await tx.coach.createMany({
    data: coachNames.slice(1).map((name, i) => ({
      name,
      qualification: degrees[i] ?? "",
      license: [0, 1, 4].includes(i) ? "Coach Level C" : "",
      specialties: "Kelas renang",
    })),
  });
  await tx.adminAccount.update({
    where: { id: role("coach").id },
    data: { name: coachNames[0] },
  });
  await tx.adminAccount.update({
    where: { id: role("student").id },
    data: { name: "Alya Putri" },
  });
  const students = [],
    passes = [];
  async function issue(person, plan, offset, key) {
    return tx.pass.create({
      data: {
        studentId: person.id,
        program: plan.program,
        name: plan.name,
        price: plan.price,
        credits: plan.credits,
        remaining: plan.credits,
        start: day(offset),
        end: plan.days ? day(offset + plan.days - 1) : null,
        requestKey: tag + key,
      },
    });
  }
  for (const [i, [name, program]] of roster.entries()) {
    const adult = program === "Grup Dewasa";
    const birthYear = adult ? 1972 + (i % 22) : 2013 + (i % 6);
    const data = {
      name,
      kind: adult ? "adult" : "child",
      gender: i % 2 === 0 ? "Perempuan" : "Laki-laki",
      birthPlace: "Ungaran",
      birthDate:
        birthYear + "-" + String(1 + (i % 12)).padStart(2, "0") + "-15",
      guardian: adult ? null : "Wali " + name.split(" ")[0],
      address: adult ? null : "Alamat contoh · Ungaran",
      answers: {},
      createdAt: new Date(when(day(-210), "10:00").getTime() - i * 60000),
    };
    const person =
      i === 0
        ? await tx.student.update({ where: { id: student.id }, data })
        : await tx.student.create({
            data: {
              ...data,
              contact: {
                create: { phone: "62000001" + String(i).padStart(4, "0") },
              },
            },
          });
    students.push(person);
    passes.push(
      await issue(
        person,
        planFor(program),
        [3, 7].includes(i) ? -28 : -10,
        "member-" + (i + 1),
      ),
    );
  }
  await tx.accountStudent.create({
    data: { accountId: role("student").id, studentId: students[1].id },
  });
  const coachIds = new Map((await tx.coach.findMany()).map(c => [c.name, c.id]));
  async function lesson({
    offset,
    time,
    coachIndex,
    group,
    participants,
    states,
    sessionReport,
  }) {
    const first = participants[0].pass;
    const plan = planFor(first.program);
    assert(participants.length <= plan.capacity);
    const date = day(offset),
      at = when(date, time);
    const duration = plan.duration ?? 60;
    const closed = !!states;
    const coachId = coachIds.get(coachNames[coachIndex]);
    const swimGroup = group ? await tx.swimGroup.upsert({
      where: { program_name: { program: plan.program, name: group } },
      create: { program: plan.program, name: group, location, coachId,
        members: { create: participants.map(({ person }) => ({ studentId: person.id })) } },
      update: {},
    }) : null;
    const l = await tx.lesson.create({
      data: {
        date,
        time,
        coach: coachNames[coachIndex],
        coachId,
        groupId: swimGroup?.id,
        location,
        groupName: group,
        program: plan.program,
        capacity: plan.capacity,
        duration,
        coachAttendance: closed ? "present" : "scheduled",
        material: sessionReport?.exercise ?? "",
        reportVersion: sessionReport ? 1 : 0,
      },
    });
    for (const [i, { pass, person }] of participants.entries()) {
      assert(
        pass.program === plan.program &&
          pass.start <= date &&
          (!pass.end || date <= pass.end),
      );
      const status = closed ? states[i] : "scheduled";
      const charged = status === "present";
      if (charged) {
        assert(pass.remaining > 0);
        pass.remaining--;
        await tx.pass.update({
          where: { id: pass.id },
          data: { remaining: pass.remaining },
        });
      }
      if (status === "absent") {
        await tx.pass.update({
          where: { id: pass.id },
          data: { access: "expired", blockedOn: date },
        });
      }
      const evaluation = charged ? sessionReport : null;
      await tx.booking.create({
        data: {
          lesson: { connect: { id: l.id } },
          student: { connect: { id: person.id } },
          pass: {
            connect: { id_studentId: { id: pass.id, studentId: person.id } },
          },
          status,
          charged,
          version: closed ? 1 : 0,
          confirmedAt: charged ? new Date(at.getTime() - 3600000) : null,
          confirmBy: closed ? null : new Date(at.getTime() + duration * 60000),
          reportedAt: evaluation
            ? new Date(at.getTime() + duration * 60000)
            : null,
          evaluation: evaluation ? { create: evaluation } : undefined,
          progress: evaluation
            ? "Mampu meniup gelembung dan meluncur dengan bantuan ringan."
            : "",
          ...(closed && {
            changes: {
              create: {
                before: "scheduled",
                after: status,
                delta: charged ? -1 : 0,
                balance: pass.remaining,
                at,
              },
            },
          }),
        },
      });
    }
  }
  const person = (i, pass = passes[i]) => ({ person: students[i], pass });
  const oldAlya = await issue(
    students[0],
    planFor("Grup Anak"),
    -46,
    "alya-history",
  );
  await lesson({
    offset: -28,
    time: "13:30",
    coachIndex: 0,
    group: "Grup Anak A",
    participants: [person(0, oldAlya)],
    states: ["present"],
    sessionReport: { ...report, breathing: 65, floating: 45, movement: 30 },
  });
  await lesson({
    offset: -21,
    time: "13:30",
    coachIndex: 0,
    group: "Grup Anak A",
    participants: [person(0, oldAlya)],
    states: ["absent"],
  });
  await lesson({
    offset: -7,
    time: "13:30",
    coachIndex: 0,
    group: "Grup Anak A",
    participants: [person(0)],
    states: ["present"],
    sessionReport: report,
  });
  const hydroTrial = await tx.plan.findUniqueOrThrow({
    where: { name: "Hydrotherapy ABK · Trial" },
  });
  const hydro = await issue(students[6], hydroTrial, 0, "nara-hydro");
  // Nara trains privately. Her hydrotherapy session has its own service pass.
  const naraPrimary = passes[6];

  const pools = (program) =>
    roster.flatMap(([, p], i) => (p === program && i >= 8 ? [i] : []));
  const kids = pools("Grup Anak"),
    adults = pools("Grup Dewasa");
  for (let d = -6; d <= -1; d++) {
    const indexes = (d % 2 === 0 ? kids : adults).slice(
      (-d - 1) * 2,
      (-d - 1) * 2 + 4,
    );
    await lesson({
      offset: d,
      time: "09:00",
      coachIndex: d % 2 === 0 ? 2 : 5,
      group: d % 2 === 0 ? "Grup Anak B" : "Dewasa A",
      participants: indexes.map((i) => person(i)),
      states: indexes.map((_, i) =>
        i === 0 && d % 3 !== 0 ? "excused" : "present",
      ),
    });
  }
  for (const d of [-20, -13, -6])
    await lesson({
      offset: d,
      time: "07:30",
      coachIndex: 5,
      group: "Dewasa A",
      participants: [person(3)],
      states: ["present"],
    });
  await lesson({
    offset: -4,
    time: "08:00",
    coachIndex: 1,
    group: "Privat",
    participants: [person(1)],
    states: ["present"],
  });
  await lesson({
    offset: -2,
    time: "13:30",
    coachIndex: 6,
    group: "Grup Anak A",
    participants: [person(5)],
    states: ["present"],
  });
  const earlierFaris = await issue(
    students[7],
    planFor("Grup Dewasa"),
    -44,
    "faris-history",
  );
  await lesson({
    offset: -12,
    time: "07:30",
    coachIndex: 1,
    group: "Dewasa B",
    participants: [person(7, earlierFaris)],
    states: ["absent"],
  });
  await lesson({
    offset: 0,
    time: "09:00",
    coachIndex: 0,
    group: "Hydrotherapy",
    participants: [person(6, hydro)],
    states: ["present"],
    sessionReport: {
      exercise: "Latihan adaptasi air",
      next: "Ulangi gerakan terarah dengan pendampingan.",
    },
  });
  let marked = 0;
  const daily = [
    [2, "Grup Anak B", [2, ...kids.slice(0, 4)]],
    [5, "Dewasa A", adults.slice(0, 6)],
    [6, "Grup Anak A", kids.slice(4, 9)],
    [3, "Grup Anak C", kids.slice(9, 13)],
    [4, "Grup Anak D", kids.slice(13, 18)],
    [1, "Dewasa B", adults.slice(6, 12)],
    [7, "Grup Anak E", kids.slice(18, 23)],
  ];
  for (const [n, [coachIndex, group, indices]] of daily.entries()) {
    await lesson({
      offset: 0,
      time: ["08:00", "07:30", "09:00", "09:30", "10:00", "10:30", "11:00"][n],
      coachIndex,
      group,
      participants: indices.map((i) => person(i)),
      states: indices.map(() => (marked++ % 5 === 0 ? "excused" : "present")),
    });
  }
  const folio = [
    [0, 0, 1, "13:30", "Grup Anak A"],
    [1, 1, 1, "08:00", "Privat"],
    [2, 2, 1, "13:30", "Grup Anak B"],
    [3, 5, 3, "07:30", "Dewasa A"],
    [4, 3, 4, "08:00", "Privat"],
    [5, 6, 4, "13:30", "Grup Anak A"],
    [7, 1, 5, "07:30", "Dewasa B"],
  ];
  for (const [i, c, d, t, g] of folio)
    await lesson({
      offset: d,
      time: t,
      coachIndex: c,
      group: g,
      participants: [person(i)],
    });
  await lesson({
    offset: 2,
    time: "09:00",
    coachIndex: 0,
    group: "Privat",
    participants: [person(6, naraPrimary)],
  });
  let slot = 0;
  for (const program of [
    "Privat Gold",
    "Privat Silver",
    "Privat Bronze",
    "Grup Anak",
    "Grup Dewasa",
  ]) {
    const indices = pools(program),
      cap = planFor(program).capacity;
    for (let j = 0; j < indices.length; j += cap) {
      const period = slot++;
      await lesson({
        offset: 1 + Math.floor(period / 12),
        time: ["10:00", "12:00", "14:00", "16:00"][Math.floor(period / 3) % 4],
        coachIndex: 8 + (period % 3),
        group: program.startsWith("Grup")
          ? program + " " + String.fromCharCode(65 + (Math.floor(j / cap) % 6))
          : "Privat",
        participants: indices.slice(j, j + cap).map((i) => person(i)),
      });
    }
  }
  const rosterIndex = new Map(students.map((s, i) => [s.id, i]));
  const contacts = await tx.student.findMany({
    where: { id: { in: students.map((s) => s.id) } },
    select: { id: true, contact: { select: { phone: true } } },
  });
  const phones = new Map(contacts.map((s) => [s.id, s.contact.phone]));
  function invoiceData(index, issued, due, amount, pass, paidDate) {
    const member = students[rosterIndex.get(pass.studentId)];
    return {
      pass: { connect: { id: pass.id } },
      amount,
      issued,
      due,
      requestKey: tag + "invoice-" + index,
      reservation: {
        create: {
          planId: plans.find((p) => p.name === pass.name)?.id,
          name: member.name,
          guardian: member.guardian ?? "",
          phone: phones.get(member.id),
          date: pass.start,
          time: "13:30",
          coach: "",
          location,
          notes: "Booking contoh untuk pratinjau FSC.",
          plan: pass.name,
          program: pass.program,
          credits: pass.credits,
          days: 35,
          price: pass.price,
        },
      },
      ...(paidDate && {
        payments: {
          create: {
            amount,
            date: paidDate,
            method: index % 3 ? "Transfer" : "Tunai",
            reference: "DEMO-" + String(index + 1).padStart(4, "0"),
            requestKey: tag + "payment-" + index,
          },
        },
      }),
    };
  }
  const paid = [
    1,
    ...pools("Privat Gold").slice(0, 7),
    0,
    2,
    3,
    5,
    7,
    ...kids.slice(0, 21),
  ];
  const unpaid = kids.slice(21, 28);
  for (const [n, i] of [...paid, ...unpaid].entries()) {
    const pass = passes[i];
    await tx.invoice.create({
      data: invoiceData(
        n,
        pass.start,
        n % 2 ? day(3) : day(-1),
        pass.price,
        pass,
        n < paid.length ? today : null,
      ),
    });
  }
  // Earlier paid packages populate the monthly chart without inflating this month's revenue.
  for (let month = 1; month <= 5; month++) {
    const anchor = new Date(today + "T00:00:00Z");
    anchor.setUTCDate(1);
    anchor.setUTCMonth(anchor.getUTCMonth() - month);
    const offset = Math.round(
      (anchor.getTime() - Date.parse(today)) / 86400000,
    );
    const plan = planFor("Privat Gold"),
      i = paid[month];
    const old = await issue(
      students[i],
      plan,
      offset,
      "finance-history-" + month,
    );
    for (const d of [0, 7, 14, 21])
      await lesson({
        offset: offset + d,
        time: "10:00",
        coachIndex: 11,
        group: "Privat",
        participants: [person(i, old)],
        states: ["present"],
      });
    await tx.invoice.create({
      data: invoiceData(
        100 + month,
        old.start,
        old.start,
        old.price,
        old,
        old.start,
      ),
    });
  }
  assert.equal(roster.length, 221);
  assert.equal(paid.length, 34);
  assert.equal(marked, 36);
  return "Data demo tersimpan.";
}
try {
  console.log(await db.$transaction(populate, { timeout: 120000 }));
} finally {
  await db.$disconnect();
}
