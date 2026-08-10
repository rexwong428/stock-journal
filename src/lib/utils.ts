import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/**
 * Format points for display - shows whole numbers only (floor).
 * Backend stores decimals (up to 2 places), UI displays integers.
 */
export function formatPoints(points: number | null | undefined): string {
  if (points == null) return "0";
  return Math.floor(points).toLocaleString();
}
