/** Chart colours. brand is a brighter step of the brand hue, so it does not look grey in thin marks. */
export const CHART = {
  brand: "#0082a5",
  open: "#57c08d",
  good: "#1f8a5b",
  warning: "#e3a13b",
  bad: "#c2413b",
  grid: "#e8edf1",
};

export const axisProps = { tick: { fontSize: 12, fill: "#64748b" }, tickLine: false, axisLine: false } as const;

export const tooltipStyle = {
  borderRadius: 10, border: "1px solid #e2e8f0", fontSize: 13, boxShadow: "0 8px 24px -8px rgb(10 33 43 / 0.16)",
};

export const formatThousands = (v: number) => (v >= 1000 ? `₹${+(v / 1000).toFixed(1)}k` : `₹${v}`);
