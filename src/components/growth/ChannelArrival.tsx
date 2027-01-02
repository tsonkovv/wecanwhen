"use client";
import { useEffect } from "react";
import { noteArrival } from "@/lib/channelCount";

/** Mounted once in the root layout: notes where this visit came from (WCW-079). */
export function ChannelArrival() {
  useEffect(() => noteArrival(), []);
  return null;
}
