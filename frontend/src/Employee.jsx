import { useEffect, useRef, useState } from "react";
import { AttachmentInput, AttachmentLink } from "./Attachment";
import { CalendarDays, ClipboardList, History, Plus, Save, Trash2 } from "lucide-react";
import { formatDay, request, taskStatuses } from "./api";
import { Badge, Locked, Notice, Remarks, Tasks, WorkspaceState } from "./ui";

let nextId = 0;
function taskRow(item = {}) {
  return {
    task_title: "",
    status: "Completed",
    details: "",
    ...item,
    id: ++nextId,
  };
}

async function historyFor(day, signal) {
  const size = 50;
  let recent;
  for (let offset = 0; ; offset += size) {
    const page = await request("get_my_logs", { limit: size, offset }, signal);
    recent ??= page.slice(0, 10);
    const entry = page.find((log) => log.log_date === day);
    const previous = page.find((log) => log.log_date < day);
    if (entry || previous || page.length < size) return { entry, previous, recent };
  }
}

function carryRows(log) {
  if (!log) return [];
  const unfinished = log.work_items.filter((item) =>
    ["In Progress", "Blocked"].includes(item.status),
  );
  const planned = (log.next_day_plan || "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .map((task_title) => ({ task_title, status: "In Progress", details: "" }));
  return [...unfinished, ...planned];
}

function EntryForm({ entry, previous, day, saved, onBusy, refresh, heading }) {
  const [rows, setRows] = useState(() => (entry ? entry.work_items.map(taskRow) : [taskRow()]));
  const [blockers, setBlockers] = useState(entry?.blockers || "");
  const [plan, setPlan] = useState(entry?.next_day_plan || "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [carried, setCarried] = useState(false);
  const [attachment, setAttachment] = useState(
    entry?.attachment ? { file_url: entry.attachment } : null,
  );
  const [uploading, setUploading] = useState(false);
  const carry = !entry && !carried ? carryRows(previous) : [];
  const locked = entry?.review_status === "Reviewed";
  function edit(id, key, value) {
    setRows((list) => list.map((row) => (row.id === id ? { ...row, [key]: value } : row)));
  }
  async function submit(event) {
    event.preventDefault();
    setError("");
    setBusy(true);
    onBusy(true);
    try {
      const work_items = rows.map(({ task_title, status, details }) => ({
        task_title: task_title.trim(),
        status,
        details,
      }));
      const result = await request("submit_log", {
        log_date: day,
        work_items,
        blockers,
        next_day_plan: plan,
        attachment: attachment?.file_url || null,
      });
      saved(result);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
      onBusy(false);
    }
  }
  return (
    <form onSubmit={submit}>
      {heading(
        carry.length > 0 && (
          <button
            type="button"
            className="secondary"
            disabled={busy || uploading}
            onClick={() => {
              setRows(carry.map(taskRow));
              setCarried(true);
            }}
          >
            Carry over from {previous.log_date}
          </button>
        ),
      )}
      {locked && <Locked />}
      {entry && <Remarks>{entry.employer_remarks}</Remarks>}
      <fieldset disabled={locked || busy || uploading} className="space-y-5">
        <div className="section-label">
          <h3>Work items</h3>
          <span>
            {rows.length} {rows.length === 1 ? "task" : "tasks"}
          </span>
        </div>
        {rows.map((row, index) => (
          <div key={row.id} className="edit-row">
            <div className="task-fields">
              <label className="task-title">
                Task title
                <input
                  required
                  maxLength={140}
                  value={row.task_title}
                  onChange={(e) => edit(row.id, "task_title", e.target.value)}
                  placeholder="What did you work on?"
                />
              </label>
              <label>
                Status
                <select value={row.status} onChange={(e) => edit(row.id, "status", e.target.value)}>
                  {taskStatuses.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
            </div>
            <div className="row-details">
              <label>
                Details
                <textarea
                  rows="1"
                  value={row.details || ""}
                  onChange={(e) => edit(row.id, "details", e.target.value)}
                  placeholder="Add a little context"
                />
              </label>
              {!locked && (
                <button
                  type="button"
                  className="icon-button remove"
                  disabled={rows.length === 1}
                  aria-label={"Remove task " + (index + 1)}
                  onClick={() => setRows(rows.filter((r) => r.id !== row.id))}
                >
                  <Trash2 size={17} />
                </button>
              )}
            </div>
          </div>
        ))}
        {!locked && (
          <button type="button" className="secondary" onClick={() => setRows([...rows, taskRow()])}>
            <Plus size={16} />
            Add task
          </button>
        )}
        <div className="two-col">
          <label>
            Blockers
            <textarea
              rows="3"
              value={blockers}
              onChange={(e) => setBlockers(e.target.value)}
              placeholder="Anything holding up progress?"
            />
          </label>
          <label>
            Next-day plan
            <textarea
              rows="3"
              value={plan}
              onChange={(e) => setPlan(e.target.value)}
              placeholder="What comes next?"
            />
          </label>
        </div>
        <AttachmentInput
          attachment={attachment}
          setAttachment={setAttachment}
          locked={locked}
          uploading={uploading}
          onUploading={(value) => {
            setUploading(value);
            onBusy(value);
          }}
          onError={setError}
        />
        {!locked && (
          <div className="entry-footer">
            <button className="primary">
              <Save size={16} />
              {busy
                ? "Saving…"
                : entry?.review_status === "Needs Clarification"
                  ? "Resubmit log"
                  : entry
                    ? "Update log"
                    : "Submit log"}
            </button>
          </div>
        )}
      </fieldset>
      {error && (
        <>
          <Notice>{error}</Notice>
          <button type="button" className="text-button" onClick={refresh}>
            Reload saved entry
          </button>
        </>
      )}
    </form>
  );
}

export default function Employee({ currentDay }) {
  const [day, setDay] = useState(currentDay);
  const [history, setHistory] = useState(null);
  const [error, setError] = useState("");
  const [version, setVersion] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const formSection = useRef(null);
  function refresh() {
    setHistory(null);
    setError("");
    setVersion((v) => v + 1);
  }
  function selectDay(value) {
    if (!value || value === day) return;
    setHistory(null);
    setMessage("");
    setError("");
    setDay(value);
  }
  useEffect(() => {
    const controller = new AbortController();
    historyFor(day, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setHistory(result);
      })
      .catch((e) => {
        if (!controller.signal.aborted) setError(e.message);
      });
    return () => controller.abort();
  }, [day, version]);
  function saved(entry) {
    const recent = [entry, ...history.recent.filter((log) => log.name !== entry.name)]
      .sort((a, b) => b.log_date.localeCompare(a.log_date))
      .slice(0, 10);
    setHistory({ entry, recent });
    setMessage("Your work log has been saved.");
  }
  function heading(action) {
    return (
      <div className="card-heading">
        <h2>Daily work entry</h2>
        {action}
        <label className="date-control">
          <CalendarDays size={16} />
          <span className="sr-only">Entry date</span>
          <input
            type="date"
            value={day}
            disabled={busy}
            onChange={(e) => selectDay(e.target.value)}
          />
        </label>
      </div>
    );
  }
  const clarifications =
    history?.recent.filter((log) => log.review_status === "Needs Clarification") || [];
  return (
    <main className="workspace">
      <header className="page-head">
        <div>
          <span className="kicker">
            <ClipboardList size={15} />
            Employee workspace
          </span>
          <h1>My work</h1>
        </div>
      </header>
      {clarifications.length > 0 && (
        <aside className="clarifications" aria-label="Logs needing clarification">
          <h2>Needs clarification</h2>
          {clarifications.map((log) => (
            <div className="clarification-row" key={log.name}>
              <div>
                <strong>{log.log_date}</strong>
                <p className="multiline">{log.employer_remarks}</p>
              </div>
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  if (day === log.log_date) refresh();
                  else selectDay(log.log_date);
                  formSection.current?.scrollIntoView({ behavior: "smooth", block: "start" });
                }}
              >
                Edit &amp; Resubmit
              </button>
            </div>
          ))}
        </aside>
      )}
      <section ref={formSection} className="panel entry">
        <Notice success>{message}</Notice>
        {history ? (
          <EntryForm
            key={day}
            entry={history.entry}
            previous={history.previous}
            heading={heading}
            day={day}
            onBusy={setBusy}
            refresh={refresh}
            saved={saved}
          />
        ) : (
          <>
            {heading(null)}
            <WorkspaceState error={error} retry={refresh} />
          </>
        )}
      </section>
      <h2 className="feed-heading">
        <History />
        My recent logs
      </h2>
      {history &&
        (history.recent.length ? (
          history.recent.map((log) => (
            <article key={log.name} className="panel log-card">
              <header className="card-heading">
                <div>
                  <h3>{formatDay(log.log_date)}</h3>
                  <small>
                    {log.work_items.length} {log.work_items.length === 1 ? "task" : "tasks"}
                  </small>
                </div>
                <Badge status={log.review_status} />
              </header>
              <Tasks items={log.work_items} />
              <AttachmentLink url={log.attachment} />
              <Remarks>{log.employer_remarks}</Remarks>
            </article>
          ))
        ) : (
          <p className="panel state">Your submitted logs will appear here.</p>
        ))}
    </main>
  );
}
