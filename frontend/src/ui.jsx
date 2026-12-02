import {
  Activity,
  AlertCircle,
  Check,
  Circle,
  Clock3,
  LockKeyhole,
  MessageSquare,
  TriangleAlert,
} from "lucide-react";
import logo from "./assets/logo.png";

export function Brand() {
  return (
    <span className="brand">
      <span className="mark">
        <img src={logo} alt="Izensphere Daily" />
      </span>
      <strong>Izensphere</strong>
      <span className="brand-edition">Daily</span>
    </span>
  );
}

export function Notice({ children, success = false }) {
  if (!children) return null;
  const Icon = success ? Check : AlertCircle;
  return (
    <div className={"notice " + (success ? "good" : "bad")} role={success ? "status" : "alert"}>
      <Icon size={17} />
      {children}
    </div>
  );
}

const badges = {
  Pending: ["amber", Clock3],
  Reviewed: ["green", Check],
  "Needs Clarification": ["rose", MessageSquare],
  Completed: ["green", Check],
  "In Progress": ["blue", Activity],
  Blocked: ["rose", TriangleAlert],
};
export function Badge({ status }) {
  const [color, Icon] = badges[status] || ["neutral", Circle];
  return (
    <span className={"badge " + color}>
      <Icon size={13} />
      {status}
    </span>
  );
}

export function Tasks({ items }) {
  return (
    <ul className="task-list">
      {items.map((item, i) => (
        <li key={item.name || i}>
          <div className="min-w-0">
            <strong>{item.task_title}</strong>
            {item.details && <p className="multiline">{item.details}</p>}
          </div>
          <Badge status={item.status} />
        </li>
      ))}
    </ul>
  );
}

export function Remarks({ children }) {
  return (
    children && (
      <aside className="remarks">
        <MessageSquare size={16} />
        <div>
          <strong>Employer remarks</strong>
          <p className="multiline">{children}</p>
        </div>
      </aside>
    )
  );
}

export function WorkspaceState({ error, retry }) {
  return error ? (
    <div className="panel state">
      <Notice>{error}</Notice>
      <button className="secondary" onClick={retry}>
        Try again
      </button>
    </div>
  ) : (
    <p className="panel state" role="status">
      Loading workspace…
    </p>
  );
}

export function Locked() {
  return (
    <div className="notice good">
      <LockKeyhole size={17} />
      Reviewed &amp; Locked
    </div>
  );
}
