export interface BarItem {
  label: string;
  value: number;
  /** Text printed at the bar's tip, e.g. "≈ 34 h" or "51.6 MB". */
  display: string;
  detail?: string;
}

/**
 * Horizontal single-series bar comparison: one hue, thin bars grown from a shared left
 * baseline (square there, 4px rounded at the data end), value printed at the tip in text ink.
 * Each row has a hover title and the list is plain text, so it reads without the colour.
 * `compact` puts the label in a left column on the same line as its bar.
 */
export function BarList({ items, caption, className = "", compact = false }: { items: BarItem[]; caption?: string; className?: string; compact?: boolean }) {
  const max = Math.max(...items.map((item) => item.value), 1);
  const bar = (item: BarItem, reserve: string) => (
    <div
      className={`shrink-0 rounded-r-[4px] bg-brand-500 ${compact ? "h-2.5" : "h-4"}`}
      style={{ width: `calc((100% - ${reserve}) * ${item.value / max})`, minWidth: item.value > 0 ? "4px" : "0" }}
    />
  );
  return (
    <figure className={className}>
      {caption && <figcaption className="text-sm font-semibold text-ink">{caption}</figcaption>}
      <ul className={`${compact ? "space-y-2" : "space-y-5"} ${caption ? (compact ? "mt-3" : "mt-5") : ""}`}>
        {items.map((item) => {
          const title = `${item.label}: ${item.display}${item.detail ? ` (${item.detail})` : ""}`;
          return compact ? (
            <li key={item.label} title={title} className="grid grid-cols-[4.5rem_1fr] items-center gap-3 text-xs">
              <span className="text-slate-500">{item.label}</span>
              <span className="flex items-center gap-2">
                {bar(item, "4.5rem")}
                <span className="whitespace-nowrap font-semibold tabular-nums text-ink">{item.display}</span>
              </span>
            </li>
          ) : (
            <li key={item.label} title={title}>
              <p className="flex items-baseline justify-between gap-3 text-sm">
                <span className="font-semibold text-ink">{item.label}</span>
                {item.detail && <span className="text-right text-xs text-slate-500">{item.detail}</span>}
              </p>
              <div className="mt-2 flex items-center gap-3">
                {bar(item, "5.5rem")}
                <span className="whitespace-nowrap text-sm font-semibold tabular-nums text-ink">{item.display}</span>
              </div>
            </li>
          );
        })}
      </ul>
    </figure>
  );
}
