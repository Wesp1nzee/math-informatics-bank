"use client";
import { useEffect } from "react";
import { captureEntry } from "./attribution";
export function EntryTracker() {
  useEffect(() => {
    captureEntry();
  }, []);
  return null;
}
