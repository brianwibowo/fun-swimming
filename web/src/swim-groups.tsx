import { useId, useState } from "react";
import { api, type Desk, type SwimGroup } from "./model";
import { Dialog } from "./dialog";
import { Form, Field } from "./forms";
import { Panel, Table, shortButton } from "./club-view";
import { TableFilters } from "./table-filters";

export function assignmentValues(values: Record<string, string>) {
  return {
    coachId: Number(values.coachId) || null,
    manualCoach: values.coachId === "manual" ? values.manualCoach : "",
  };
}

export function AssignmentFields({
  desk,
  coachId,
  manualCoach,
  location,
}: {
  desk: Desk;
  coachId?: number | null;
  manualCoach?: string | null;
  location?: string;
}) {
  const [choice, choose] = useState(
    coachId ? String(coachId) : manualCoach ? "manual" : "",
  );
  const list = useId();
  const locations = new Set([
    desk.settings.location,
    ...desk.swimGroups.map((g) => g.location),
    ...desk.lessons.map((l) => l.location),
  ]);
  return (
    <>
      <Field label="Pelatih (opsional)">
        <select
          name="coachId"
          value={choice}
          onChange={(e) => choose(e.target.value)}
        >
          <option value="">Belum ditentukan</option>
          {desk.coaches
            .filter((c) => c.active || c.id === coachId)
            .map((c) => (
              <option key={c.id} value={c.id} disabled={!c.active}>
                {c.name}
                {!c.active && " (nonaktif)"}
              </option>
            ))}
          <option value="manual">Masukkan nama manual</option>
        </select>
      </Field>
      {choice === "manual" && (
        <Field label="Nama pelatih manual">
          <input
            name="manualCoach"
            defaultValue={manualCoach ?? ""}
            maxLength={180}
            required
          />
          <small>
            Nama ini hanya tampil di jadwal dan laporan. Pilih pelatih terdaftar
            untuk akses akun dan honor.
          </small>
        </Field>
      )}
      <Field label="Lokasi / lapangan">
        <input
          name="location"
          list={list}
          required
          maxLength={180}
          defaultValue={location ?? desk.settings.location}
        />
        <datalist id={list}>
          {[...locations].map((l) => (
            <option value={l} key={l} />
          ))}
        </datalist>
      </Field>
    </>
  );
}

function GroupEditor({
  group,
  desk,
  saved,
}: {
  group?: SwimGroup;
  desk: Desk;
  saved: () => Promise<void>;
}) {
  const [members, setMembers] = useState(
    group?.members.map((m) => m.studentId) ?? [],
  );
  const [selected, select] = useState("");
  const available = desk.students
    .filter((s) => !members.includes(s.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  const programs = [
    ...new Set([
      ...desk.plans.filter((p) => p.enabled).map((p) => p.program),
      ...(group ? [group.program] : []),
    ]),
  ];
  return (
    <Form
      label="Simpan grup"
      submit={async (v) => {
        await api(
          group ? "groups/" + group.id : "groups",
          group ? "PUT" : "POST",
          {
            ...assignmentValues(v),
            name: v.name,
            program: v.program,
            location: v.location,
            studentIds: members,
            version: group?.version,
          },
        );
        await saved();
      }}
    >
      <div className="group-fields">
        <div className="pair">
          <Field label="Nama grup">
            <input
              required
              maxLength={180}
              name="name"
              defaultValue={group?.name}
            />
          </Field>
          <Field label="Kategori">
            <select name="program" required defaultValue={group?.program}>
              {programs.map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </Field>
        </div>
        <div className="pair">
          <AssignmentFields
            desk={desk}
            coachId={group?.coachId}
            manualCoach={group?.manualCoach}
            location={group?.location}
          />
        </div>
        <h3>Anggota grup ({members.length})</h3>
        <p className="subtle">
          Perubahan anggota hanya berlaku untuk sesi baru.
        </p>
        <div className="member-add">
          <Field label="Pilih murid">
            <select value={selected} onChange={(e) => select(e.target.value)}>
              <option value="">Pilih nama murid</option>
              {available.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name} · #{s.id}
                  {s.guardian && " · " + s.guardian}
                </option>
              ))}
            </select>
          </Field>
          <button
            type="button"
            className="secondary"
            data-tone="accent"
            disabled={!selected}
            onClick={() => {
              setMembers([Number(selected), ...members]);
              select("");
            }}
          >
            Tambah murid
          </button>
        </div>
        <Table
          rows={desk.students.filter((s) => members.includes(s.id))}
          filters={[]}
          heads={["Nama murid", "ID", "Wali", "Aksi"]}
          empty="Belum ada anggota grup."
        >
          {(s) => (
            <tr key={s.id}>
              <td>{s.name}</td>
              <td>#{s.id}</td>
              <td>{s.guardian || "—"}</td>
              <td>
                <button
                  type="button"
                  className="link"
                  data-tone="danger"
                  aria-label={"Keluarkan " + s.name}
                  data-changes-form
                  onClick={() =>
                    setMembers(members.filter((id) => id !== s.id))
                  }
                >
                  Keluarkan
                </button>
              </td>
            </tr>
          )}
        </Table>
      </div>
    </Form>
  );
}

export function SwimGroups({
  desk,
  reload,
}: {
  desk: Desk;
  reload: () => Promise<void>;
}) {
  const [editing, edit] = useState<SwimGroup | "new" | null>(null);
  const [query, search] = useState("");
  const coachName = (g: SwimGroup) =>
    desk.coaches.find((c) => c.id === g.coachId)?.name ||
    g.manualCoach ||
    "Belum ditentukan";
  const rows = desk.swimGroups.filter((g) =>
    [g.name, g.program, g.location, coachName(g)]
      .join(" ")
      .toLowerCase()
      .includes(query.toLowerCase().trim()),
  );
  return (
    <Panel
      title="Grup latihan"
      action={shortButton("Tambah grup", () => edit("new"), "primary")}
    >
      <TableFilters
        hint="Cari grup, kategori, pelatih, atau lokasi"
        search={query}
        changeSearch={search}
        count={rows.length}
        unit="grup"
      />
      <Table
        rows={rows}
        filters={[query]}
        heads={[
          "Nama grup",
          "Kategori",
          "Pelatih",
          "Lokasi / lapangan",
          "Anggota",
          "Aksi",
        ]}
      >
        {(g) => (
          <tr key={g.id}>
            <td>
              <button className="link" onClick={() => edit(g)}>
                {g.name}
              </button>
            </td>
            <td>{g.program}</td>
            <td>
              {coachName(g)}
              {g.manualCoach && <small>Nama manual</small>}
            </td>
            <td>{g.location}</td>
            <td>{g.members.length} murid</td>
            <td>{shortButton("Kelola grup", () => edit(g), "accent")}</td>
          </tr>
        )}
      </Table>
      {editing && (
        <Dialog
          title={editing === "new" ? "Tambah grup" : "Detail grup"}
          close={() => edit(null)}
          confirmDiscard="Buang perubahan grup?"
        >
          <GroupEditor
            group={editing === "new" ? undefined : editing}
            desk={desk}
            saved={async () => {
              await reload();
              edit(null);
            }}
          />
        </Dialog>
      )}
    </Panel>
  );
}
