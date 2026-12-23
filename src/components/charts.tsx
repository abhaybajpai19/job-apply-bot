"use client";

import { Bar, BarChart, CartesianGrid, LabelList, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

// Validated categorical slots (dataviz reference palette, light mode)
const SERIES_1 = "#257de0"; // blue
const SERIES_2 = "#f47230"; // orange
const GRID = "#e8eaee";
const AXIS = "#666666";
const TEXT = "#191919";

const tooltipStyle = {
  contentStyle: { borderRadius: 8, border: "1px solid #e2e8f0", fontSize: 12, boxShadow: "0 4px 12px rgba(15,23,42,.08)" },
  labelStyle: { color: TEXT, fontWeight: 600, marginBottom: 4 },
  itemStyle: { color: TEXT, padding: 0 },
};

export function ActivityChart({ data }: { data: { day: string; sent: number; replies: number }[] }) {
  return (
    <div className="h-64 w-full">
      <ResponsiveContainer>
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: -16 }}>
          <CartesianGrid stroke={GRID} vertical={false} />
          <XAxis dataKey="day" tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={{ stroke: GRID }} interval="preserveStartEnd" minTickGap={24} />
          <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: AXIS }} tickLine={false} axisLine={false} />
          <Tooltip {...tooltipStyle} cursor={{ stroke: "#94a3b8", strokeWidth: 1 }} />
          <Legend iconType="plainline" wrapperStyle={{ fontSize: 12, color: TEXT }} verticalAlign="top" align="right" height={28} />
          <Line type="monotone" dataKey="sent" name="Applications sent" stroke={SERIES_1} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
          <Line type="monotone" dataKey="replies" name="Replies" stroke={SERIES_2} strokeWidth={2} dot={false} activeDot={{ r: 4, strokeWidth: 2, stroke: "#fff" }} />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}

/** Single-series horizontal bar: category names on the axis, values at the bar ends. */
export function HBarChart({ data, valueLabel }: { data: { name: string; value: number }[]; valueLabel: string }) {
  const h = Math.max(120, data.length * 34 + 16);
  return (
    <div className="w-full" style={{ height: h }}>
      <ResponsiveContainer>
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 36, bottom: 4, left: 8 }} barCategoryGap={8}>
          <XAxis type="number" hide allowDecimals={false} />
          <YAxis type="category" dataKey="name" width={96} tick={{ fontSize: 12, fill: TEXT }} tickLine={false} axisLine={false} />
          <Tooltip {...tooltipStyle} cursor={{ fill: "#f1f5f9" }} formatter={(v) => [v, valueLabel]} />
          <Bar dataKey="value" name={valueLabel} fill={SERIES_1} radius={[0, 4, 4, 0]} maxBarSize={18}>
            <LabelList dataKey="value" position="right" style={{ fontSize: 12, fill: TEXT }} />
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
