import { cn } from "@/lib/utils";
import { formatUsd } from "@/lib/format";

export function PnlValue({ value, className }: { value: number | null | undefined; className?: string }) {
  if (value === null || value === undefined) {
    return <span className={cn("text-muted-foreground", className)}>—</span>;
  }
  return (
    <span className={cn(value > 0 ? "text-profit" : value < 0 ? "text-loss" : "text-muted-foreground", className)}>
      {value > 0 ? "+" : ""}
      {formatUsd(value)}
    </span>
  );
}
