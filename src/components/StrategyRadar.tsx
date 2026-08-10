import { PolarAngleAxis, PolarGrid, PolarRadiusAxis, Radar, RadarChart, ResponsiveContainer } from "recharts";
import type { RadarPoint } from "@/services/strategyStats";

export function StrategyRadar({ points, color, compact }: { points: RadarPoint[]; color: string; compact?: boolean }) {
  return (
    <ResponsiveContainer width="100%" height="100%">
      <RadarChart data={points} cx="50%" cy="50%" outerRadius={compact ? "68%" : "75%"}>
        <PolarGrid stroke="hsl(var(--border))" />
        <PolarAngleAxis
          dataKey="axis"
          tick={{ fontSize: compact ? 9 : 11, fill: "hsl(var(--muted-foreground))" }}
        />
        <PolarRadiusAxis domain={[0, 100]} tick={false} axisLine={false} />
        <Radar dataKey="value" stroke={color} fill={color} fillOpacity={0.25} isAnimationActive={false} />
      </RadarChart>
    </ResponsiveContainer>
  );
}
