import { useEffect, useState } from "react";
import { Eye, EyeOff, Plus } from "lucide-react";
import { request } from "./api";
import { Notice, WorkspaceState } from "./ui";

function MemberForm({ record, busy, submit, cancel }) {
  const [show, setShow] = useState(false);
  function save(event) {
    event.preventDefault();
    const data = Object.fromEntries(new FormData(event.currentTarget));
    if (record) {
      data.member_name = record.name;
      data.new_password = data.password;
      delete data.password;
    }
    submit(record ? "update_member" : "add_member", data);
  }
  return (
    <form className="panel member-form" onSubmit={save}>
      <h3>{record ? "Edit member" : "Add employee"}</h3>
      <fieldset disabled={busy} className="two-col">
        <label>
          Full name
          <input name="full_name" defaultValue={record?.full_name} required maxLength={140} />
        </label>
        <label>
          Email
          <input
            name="email"
            type="email"
            placeholder="you@izensphere.com"
            defaultValue={record?.user}
            required
            disabled={!!record}
          />
        </label>
        <label>
          {record ? "New password" : "Password"}
          <span className="password-field">
            <input
              name="password"
              minLength={8}
              type={show ? "text" : "password"}
              autoComplete="new-password"
            />
            <button
              type="button"
              className="icon-button"
              onClick={() => setShow(!show)}
              aria-label={show ? "Hide password" : "Show password"}
            >
              {show ? <EyeOff size={16} /> : <Eye size={16} />}
            </button>
          </span>
          <small>
            {record
              ? "Leave blank to keep the current password."
              : "Optional when linking an existing Frappe user."}
          </small>
        </label>
        <label>
          Role
          <select name="tracker_role" defaultValue={record?.tracker_role || "Employee"}>
            <option>Employee</option>
            <option>Employer</option>
          </select>
        </label>
        <label>
          Department
          <input name="department" defaultValue={record?.department || ""} maxLength={140} />
        </label>
        <label>
          Designation
          <input name="designation" defaultValue={record?.designation || ""} maxLength={140} />
        </label>
      </fieldset>
      <div className="review-actions">
        <button disabled={busy} className="primary">
          {busy ? "Saving…" : "Save member"}
        </button>
        <button type="button" disabled={busy} className="secondary" onClick={cancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}

export default function TeamMembers({ member, onChange }) {
  const [members, setMembers] = useState(null);
  const [version, setVersion] = useState(0);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [loadError, setLoadError] = useState("");
  const [message, setMessage] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    setLoadError("");
    request("get_members", {}, controller.signal)
      .then((list) => {
        if (!controller.signal.aborted) setMembers(list);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setLoadError(e.message);
      });
    return () => controller.abort();
  }, [version]);
  async function save(endpoint, data) {
    setBusy(true);
    setError("");
    setMessage("");
    try {
      const result = await request(endpoint, data);
      const updated = endpoint === "add_member" ? result.member : result;
      setForm(null);
      setMembers(null);
      setVersion((v) => v + 1);
      onChange(updated);
      setMessage(result.existing_user_linked ? "Existing Frappe user linked." : "Member saved.");
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }
  function open(record) {
    setError("");
    setMessage("");
    setForm(record);
  }
  return (
    <section>
      <header className="card-heading">
        <div>
          <h2>Team members</h2>
          {members && (
            <small>{members.filter((m) => Number(m.is_active)).length} active members</small>
          )}
        </div>
        <button className="primary" disabled={busy} onClick={() => open("new")}>
          <Plus size={16} />
          Add Employee
        </button>
      </header>
      <Notice>{error}</Notice>
      <Notice success>{message}</Notice>
      {form && (
        <MemberForm
          key={form.name || "new"}
          record={form === "new" ? null : form}
          busy={busy}
          submit={save}
          cancel={() => open(null)}
        />
      )}
      {loadError || !members ? (
        <WorkspaceState error={loadError} retry={() => setVersion((v) => v + 1)} />
      ) : (
        <ul className="member-list">
          {members.map((person) => (
            <li className="panel member-row" key={person.name}>
              <div>
                <h3>{person.full_name || person.user}</h3>
                <small>{person.user}</small>
              </div>
              <div>
                <span className="badge neutral">{person.tracker_role}</span>
                <small>{[person.department, person.designation].filter(Boolean).join(" · ")}</small>
              </div>
              <span className={"badge " + (person.is_active ? "green" : "rose")}>
                {person.is_active ? "Active" : "Inactive"}
              </span>
              <div className="review-actions">
                <button className="secondary" disabled={busy} onClick={() => open(person)}>
                  Edit
                </button>
                <button
                  className="secondary"
                  disabled={busy || person.name === member.name}
                  onClick={() =>
                    save("update_member", {
                      member_name: person.name,
                      is_active: person.is_active ? 0 : 1,
                    })
                  }
                >
                  {person.is_active ? "Deactivate" : "Reactivate"}
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
