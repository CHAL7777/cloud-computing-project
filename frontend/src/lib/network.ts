"use client";

import { useEffect, useState } from "react";

// The Network Information API (Chrome / Android browsers — what most Ethiopian students
// use). Firefox and Safari do not expose it; then `supported` is false and the UI simply
// does not show a recommendation.
interface NetworkInformation extends EventTarget {
  saveData?: boolean;
  effectiveType?: "slow-2g" | "2g" | "3g" | "4g";
  downlink?: number; // Mbit/s estimate
}

export interface ConnectionInfo {
  supported: boolean;
  saveData: boolean;
  effectiveType?: string;
  downlinkMbps?: number;
}

/** 360p video is capped at 600 kbps + 64 kbps audio; below ~0.8 Mbit/s it will stall. */
const VIDEO_MIN_MBPS = 0.8;

function connection(): NetworkInformation | undefined {
  if (typeof navigator === "undefined") return undefined;
  return (navigator as Navigator & { connection?: NetworkInformation }).connection;
}

/** One-off read of the current connection (call only in the browser). */
export function readConnection(): ConnectionInfo {
  const c = connection();
  if (!c) return { supported: false, saveData: false };
  return { supported: true, saveData: Boolean(c.saveData), effectiveType: c.effectiveType, downlinkMbps: c.downlink };
}

/** Live connection info; null until mounted (pages are pre-rendered without a browser). */
export function useConnection(): ConnectionInfo | null {
  const [info, setInfo] = useState<ConnectionInfo | null>(null);
  useEffect(() => {
    setInfo(readConnection());
    const c = connection();
    if (!c) return;
    const update = () => setInfo(readConnection());
    c.addEventListener("change", update);
    return () => c.removeEventListener("change", update);
  }, []);
  return info;
}

/** True when the browser reports Data Saver or a connection too slow for 360p video. */
export function isConstrained(info: ConnectionInfo | null): boolean {
  if (!info?.supported) return false;
  if (info.saveData || info.effectiveType === "slow-2g" || info.effectiveType === "2g") return true;
  return info.downlinkMbps !== undefined && info.downlinkMbps > 0 && info.downlinkMbps < VIDEO_MIN_MBPS;
}

export function describeConnection(info: ConnectionInfo | null): string | null {
  if (!info?.supported) return null;
  const parts = [info.effectiveType?.toUpperCase()];
  if (info.downlinkMbps) parts.push(`~${info.downlinkMbps < 1 ? info.downlinkMbps.toFixed(1) : Math.round(info.downlinkMbps)} Mbit/s`);
  if (info.saveData) parts.push("Data Saver on");
  return parts.filter(Boolean).join(" · ") || null;
}
