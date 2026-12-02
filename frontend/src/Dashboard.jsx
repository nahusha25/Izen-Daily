import { useEffect, useState } from "react";
import {
  CalendarDays,
  Check,
  CheckCheck,
  ClipboardCheck,
  Clock3,
  Filter,
  LayoutDashboard,
  MessageSquare,
  TriangleAlert,
  UserRoundMinus,
  UsersRound,
} from "lucide-react";
import { formatDay, request, reviewStatuses } from "./api";
import { Badge, Notice, Tasks, WorkspaceState } from "./ui";
import { AttachmentLink } from "./Attachment";
import TeamMembers from "./TeamMembers";

function TeamCard({ log, reviewed }) {
  const [remarks, setRemarks] = useState(log.employer_remarks || "");
  const [busy, setBusy] = useState("");
  const [error, setError] = useState("");
  async function review(status) {
    setBusy(status);
    setError("");
    try {
      const updated = await request("review_log", {
        log_name: log.name,
        review_status: status,
        employer_remarks: remarks,
      });
      reviewed(updated);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy("");
    }
  }
  return (
    <article className="panel log-card">
      <header className="card-heading">
        <div className="identity">
          <span className="avatar large">{(log.member_name || log.member).slice(0, 1)}</span>
          <div>
            <h3>{log.member_name || log.member}</h3>
            <small>
              {[
                log.department,
                log.work_items.length + (log.work_items.length === 1 ? " task" : " tasks"),
              ]
                .filter(Boolean)
                .join(" · ")}
            </small>
          </div>
        </div>
        <Badge status={log.review_status} />
      </header>
      <Tasks items={log.work_items} />
      <AttachmentLink url={log.attachment} preview />
      {log.blockers && (
        <aside className="blockers">
          <TriangleAlert size={17} />
          <div>
            <strong>Blockers</strong>
            <p className="multiline">{log.blockers}</p>
          </div>
        </aside>
      )}
      {log.next_day_plan && (
        <div className="plan">
          <strong>Next-day plan</strong>
          <p className="multiline">{log.next_day_plan}</p>
        </div>
      )}
      <div className="review-area">
        <label>
          Employer remarks
          <textarea
            rows="2"
            value={remarks}
            disabled={!!busy}
            placeholder="Add feedback for this employee"
            onChange={(e) => setRemarks(e.target.value)}
          />
        </label>
        <Notice>{error}</Notice>
        <div className="review-actions">
          <button className="primary" disabled={!!busy} onClick={() => review("Reviewed")}>
            <CheckCheck size={16} />
            {busy === "Reviewed" ? "Saving…" : "Mark Reviewed"}
          </button>
          <button
            className="secondary"
            disabled={!!busy}
            onClick={() => review("Needs Clarification")}
          >
            <MessageSquare size={15} />
            {busy === "Needs Clarification" ? "Saving…" : "Needs Clarification"}
          </button>
        </div>
      </div>
    </article>
  );
}

function Metric({ title, value, icon: Icon, color }) {
  return (
    <div className="metric">
      <span className={"metric-icon " + color}>
        <Icon size={19} />
      </span>
      <div>
        <span>{title}</span>
        <strong>{value ?? "—"}</strong>
      </div>
    </div>
  );
}

export default function Dashboard({ currentDay, member, onMemberChange }) {
  const [tab, setTab] = useState("feed");
  const [day, setDay] = useState(currentDay);
  const [person, setPerson] = useState("");
  const [status, setStatus] = useState("");
  const [blocked, setBlocked] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [attempt, setAttempt] = useState(0);
  const [notice, setNotice] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const load = (log_date) => request("get_team_feed", { log_date }, controller.signal);
    async function refresh() {
      const selected = load(day);
      const [feed, daily] = await Promise.all([
        selected,
        day === currentDay ? selected : load(currentDay),
      ]);
      if (!controller.signal.aborted) setData({ day, feed, daily });
    }
    refresh().catch((e) => {
      if (!controller.signal.aborted) setError(e.message);
    });
    return () => controller.abort();
  }, [day, currentDay, attempt]);
  const feed = data?.day === day ? data.feed : null;
  const daily = data?.daily;
  const people = new Map();
  feed?.logs.forEach((log) => people.set(log.member, log.member_name || log.member));
  feed?.missing_members.forEach((member) =>
    people.set(member.name, member.full_name || member.user),
  );
  const visible = feed?.logs.filter(
    (log) =>
      (!person || log.member === person) &&
      (!status || log.review_status === status) &&
      (!blocked || log.blockers),
  );
  function reviewed(updated) {
    function update(group) {
      return {
        ...group,
        logs: group.logs.map((log) => (log.name === updated.name ? { ...log, ...updated } : log)),
      };
    }
    setData(
      (previous) =>
        previous && { ...previous, feed: update(previous.feed), daily: update(previous.daily) },
    );
    setNotice("Review saved.");
  }
  return (
    <main className="workspace dashboard">
      <header className="page-head">
        <div>
          <span className="kicker">
            <LayoutDashboard size={15} />
            Employer workspace
          </span>
          <h1>Team dashboard</h1>
        </div>
        <span className="calendar-summary">
          <CalendarDays size={16} />
          {formatDay(currentDay)}
        </span>
      </header>
      <nav className="team-tabs" aria-label="Dashboard views">
        <button aria-pressed={tab === "feed"} onClick={() => setTab("feed")}>
          Team Feed
        </button>
        <button aria-pressed={tab === "members"} onClick={() => setTab("members")}>
          Team Members
        </button>
      </nav>
      {tab === "members" ? (
        <TeamMembers
          member={member}
          onChange={(updated) => {
            if (updated.name === member.name) onMemberChange(updated);
            setError("");
            setAttempt((value) => value + 1);
          }}
        />
      ) : (
        <>
          <section className="metrics" aria-label="Today's overview">
            <Metric
              title="Submitted Today"
              value={daily?.logs.length}
              icon={ClipboardCheck}
              color="green"
            />
            <Metric
              title="Missing Today"
              value={daily?.missing_members.length}
              icon={UserRoundMinus}
              color="neutral"
            />
            <Metric
              title="Pending Review"
              value={daily?.logs.filter((l) => l.review_status === "Pending").length}
              icon={Clock3}
              color="amber"
            />
            <Metric
              title="Open Blockers"
              value={daily?.logs.filter((l) => l.blockers).length}
              icon={TriangleAlert}
              color="rose"
            />
          </section>
          <div className="panel filters">
            <Filter size={18} />
            <label>
              Date
              <input
                type="date"
                value={day}
                onChange={(e) => {
                  if (e.target.value) {
                    setDay(e.target.value);
                    setPerson("");
                    setError("");
                    setNotice("");
                  }
                }}
              />
            </label>
            <label>
              Employee
              <select value={person} onChange={(e) => setPerson(e.target.value)}>
                <option value="">All employees</option>
                {[...people]
                  .sort((a, b) => a[1].localeCompare(b[1]))
                  .map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
              </select>
            </label>
            <label>
              Review status
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">All statuses</option>
                {reviewStatuses.map((s) => (
                  <option key={s}>{s}</option>
                ))}
              </select>
            </label>
            <label className="toggle">
              <input
                type="checkbox"
                checked={blocked}
                onChange={(e) => setBlocked(e.target.checked)}
              />
              <span aria-hidden="true" />
              Has Blockers
            </label>
          </div>
          {error || !feed ? (
            <WorkspaceState
              error={error}
              retry={() => {
                setError("");
                setAttempt((v) => v + 1);
              }}
            />
          ) : (
            <>
              <section className="missing">
                <UsersRound size={18} />
                <h3>Not Submitted</h3>
                <div className="chips">
                  {feed.missing_members.length ? (
                    feed.missing_members.map((m) => (
                      <span key={m.name}>{m.full_name || m.user}</span>
                    ))
                  ) : (
                    <span>
                      <Check size={13} />
                      All employees accounted for
                    </span>
                  )}
                </div>
              </section>
              <div className="feed-title">
                <h2>Team feed</h2>
                <small>
                  {visible.length} {visible.length === 1 ? "log" : "logs"}
                </small>
              </div>
              <Notice success>{notice}</Notice>
              {visible.length ? (
                visible.map((log) => <TeamCard key={log.name} log={log} reviewed={reviewed} />)
              ) : (
                <p className="panel state">No logs match this selection.</p>
              )}
            </>
          )}
        </>
      )}
    </main>
  );
}
