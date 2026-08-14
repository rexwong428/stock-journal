import type { ReactNode } from "react";
import { Navigate } from "react-router-dom";
import { useIsAnalyst } from "@/hooks/useProfile";

/** Client-side companion to the is_analyst RLS gate: keeps non-analysts off
 *  /analysis, where every query would come back empty anyway. The database
 *  policies are the real boundary — this only avoids a dead page. */
export function AnalystRoute({ children }: { children: ReactNode }) {
  const { isAnalyst, loading } = useIsAnalyst();
  if (loading) {
    return (
      <div className="flex min-h-[50vh] items-center justify-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-primary border-t-transparent" />
      </div>
    );
  }
  if (!isAnalyst) return <Navigate to="/" replace />;
  return <>{children}</>;
}
