import { useState } from 'react';
import { AreaChart, Area, BarChart, Bar, PieChart, Pie, Cell, XAxis, YAxis, Tooltip, Legend, ResponsiveContainer, CartesianGrid } from 'recharts';
import { useFetch } from '../lib/hooks';
import { PageHeader, Spinner, Select, EmptyState } from '../components/ui';
import { STATUSES, STATUS_ORDER, ISSUE_TYPES, PRIORITIES, REQUEST_STATUSES, REQUEST_TYPES, ENVIRONMENTS, DEPLOYMENT_STATUSES, CHART_COLORS } from '../lib/constants';
import { fmtDate } from '../lib/utils';

const STATUS_HEX = { 'To Do': '#94a3b8', 'In Progress': '#3b82f6', 'Code Review': '#8b5cf6', Testing: '#f59e0b', Done: '#10b981' };
const toRows = (map, labels) => Object.entries(map || {}).map(([k, v]) => ({ name: labels?.[k]?.label || labels?.[k] || k, value: v }));

function ChartCard({ title, subtitle, children, className = '' }) {
  return (
    <div className={`card p-4 ${className}`}>
      <h3 className="text-sm font-semibold text-slate-700">{title}</h3>
      {subtitle && <p className="text-xs text-slate-500">{subtitle}</p>}
      <div className="mt-3 h-64">{children}</div>
    </div>
  );
}

function Donut({ rows, colors }) {
  if (!rows.length || rows.every((r) => !r.value)) return <EmptyState title="No data" />;
  return (
    <ResponsiveContainer>
      <PieChart>
        <Pie data={rows} dataKey="value" nameKey="name" innerRadius={55} outerRadius={85} paddingAngle={2}>
          {rows.map((r, i) => <Cell key={r.name} fill={colors?.[r.name] || CHART_COLORS[i % CHART_COLORS.length]} />)}
        </Pie>
        <Tooltip />
        <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
      </PieChart>
    </ResponsiveContainer>
  );
}

function SimpleBar({ rows, color = '#6366f1' }) {
  if (!rows.length) return <EmptyState title="No data" />;
  return (
    <ResponsiveContainer>
      <BarChart data={rows}>
        <CartesianGrid vertical={false} stroke="#f1f5f9" />
        <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} interval={0} />
        <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={28} />
        <Tooltip cursor={{ fill: '#f8fafc' }} />
        <Bar dataKey="value" fill={color} radius={[4, 4, 0, 0]} />
      </BarChart>
    </ResponsiveContainer>
  );
}

export default function Analytics() {
  const [days, setDays] = useState(30);
  const { data, loading } = useFetch('/dashboard/analytics', { days });
  if (loading || !data) return <Spinner />;
  const statusRows = STATUS_ORDER.map((s) => ({ name: STATUSES[s].label, value: data.issues.byStatus[s] || 0 }));
  const turnaround = data.requests.turnaround.map((t) => ({ name: REQUEST_TYPES[t._id]?.label || t._id, value: Math.round(t.avgHours * 10) / 10 }));

  return (
    <div>
      <PageHeader title="Analytics" subtitle="Delivery throughput, workload, velocity and change management metrics."
        actions={<Select className="w-36" value={days} onChange={(e) => setDays(Number(e.target.value))} options={[{ value: 7, label: 'Last 7 days' }, { value: 30, label: 'Last 30 days' }, { value: 90, label: 'Last 90 days' }]} />} />
      <div className="grid gap-4 lg:grid-cols-3">
        <ChartCard title="Created vs completed tickets" subtitle={`Daily, last ${days} days`} className="lg:col-span-2">
          <ResponsiveContainer>
            <AreaChart data={data.issues.trend.map((t) => ({ ...t, label: fmtDate(t.date, 'dd MMM') }))}>
              <defs>
                <linearGradient id="gc" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#6366f1" stopOpacity={0.3} /><stop offset="100%" stopColor="#6366f1" stopOpacity={0} /></linearGradient>
                <linearGradient id="gd" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#10b981" stopOpacity={0.3} /><stop offset="100%" stopColor="#10b981" stopOpacity={0} /></linearGradient>
              </defs>
              <CartesianGrid vertical={false} stroke="#f1f5f9" />
              <XAxis dataKey="label" fontSize={11} tickLine={false} axisLine={false} minTickGap={20} />
              <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={28} />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Area type="monotone" dataKey="created" name="Created" stroke="#6366f1" fill="url(#gc)" strokeWidth={2} />
              <Area type="monotone" dataKey="completed" name="Completed" stroke="#10b981" fill="url(#gd)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Tickets by status"><Donut rows={statusRows.filter((r) => r.value)} colors={STATUS_HEX} /></ChartCard>

        <ChartCard title="Developer workload" subtitle="Tickets per assignee by stage" className="lg:col-span-2">
          {data.workload.length ? (
            <ResponsiveContainer>
              <BarChart data={data.workload}>
                <CartesianGrid vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis allowDecimals={false} fontSize={11} tickLine={false} axisLine={false} width={28} />
                <Tooltip cursor={{ fill: '#f8fafc' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="todo" name="To Do" stackId="a" fill="#94a3b8" />
                <Bar dataKey="inProgress" name="In progress / review / testing" stackId="a" fill="#6366f1" />
                <Bar dataKey="done" name="Done" stackId="a" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <EmptyState title="No assigned tickets" />}
        </ChartCard>
        <ChartCard title="Tickets by type"><Donut rows={toRows(data.issues.byType, ISSUE_TYPES)} /></ChartCard>

        <ChartCard title="Sprint velocity" subtitle="Story points committed vs completed (last completed sprints)" className="lg:col-span-2">
          {data.velocity.length ? (
            <ResponsiveContainer>
              <BarChart data={data.velocity}>
                <CartesianGrid vertical={false} stroke="#f1f5f9" />
                <XAxis dataKey="name" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis fontSize={11} tickLine={false} axisLine={false} width={28} />
                <Tooltip cursor={{ fill: '#f8fafc' }} />
                <Legend wrapperStyle={{ fontSize: 12 }} />
                <Bar dataKey="committed" name="Committed" fill="#c7d2fe" radius={[4, 4, 0, 0]} />
                <Bar dataKey="completed" name="Completed" fill="#6366f1" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          ) : <EmptyState title="No completed sprints yet" />}
        </ChartCard>
        <ChartCard title="Tickets by priority"><SimpleBar rows={['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((p) => ({ name: PRIORITIES[p].label, value: data.issues.byPriority[p] || 0 }))} color="#f59e0b" /></ChartCard>

        <ChartCard title="Requests by type"><Donut rows={toRows(data.requests.byType, Object.fromEntries(Object.entries(REQUEST_TYPES).map(([k, v]) => [k, v.label])))} /></ChartCard>
        <ChartCard title="Requests by status"><SimpleBar rows={toRows(data.requests.byStatus, REQUEST_STATUSES)} color="#8b5cf6" /></ChartCard>
        <ChartCard title="Avg. approval turnaround" subtitle="Hours from submission to decision"><SimpleBar rows={turnaround} color="#06b6d4" /></ChartCard>

        <ChartCard title="Deployments by environment"><Donut rows={toRows(data.deployments.byEnvironment, ENVIRONMENTS)} /></ChartCard>
        <ChartCard title="Deployments by status" className="lg:col-span-2"><SimpleBar rows={toRows(data.deployments.byStatus, DEPLOYMENT_STATUSES)} color="#10b981" /></ChartCard>
      </div>
    </div>
  );
}
