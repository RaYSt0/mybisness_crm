import type { ReactNode } from "react";
import { ArrowUpRight, Users } from "lucide-react";

export function PageHeading({ eyebrow, title, description, action }: {
    eyebrow?: string;
    title: string;
    description?: string;
    action?: ReactNode;
}) { return <div className="page-heading"><div>{eyebrow && <span className="eyebrow">{eyebrow}</span>}<h1>{title}</h1>{description && <p>{description}</p>}</div>{action}</div>; }

export function Metric({ icon: Icon, label, value, delta, trend, tint }: {
    icon: typeof Users;
    label: string;
    value: string;
    delta: string;
    trend: string;
    tint: string;
}) { return <div className="metric-card"><div className={`metric-icon ${tint}`}><Icon size={18}/></div><span className="metric-label">{label}</span><b className="metric-value">{value}</b><small className={trend === "up" ? "positive" : trend === "down" ? "warning" : "muted"}>{trend === "up" && <ArrowUpRight size={13}/>} {delta}</small></div>; }

export function StatusBadge({ value, tone }: {
    value: string;
    tone: string;
}) { return <span className={`status-badge ${tone}`}>{value}</span>; }

export function DetailRow({ label, value }: {
    label: string;
    value: string;
}) { return <div className="detail-row"><span>{label}</span><b>{value}</b></div>; }
