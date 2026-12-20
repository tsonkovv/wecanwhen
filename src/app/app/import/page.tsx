import type { Metadata } from "next";
import { CalendarImport } from "@/components/app/CalendarImport";
import "./import.css";

export const metadata: Metadata = { title: "Bring in your calendar" };

export default function ImportPage() {
  return <CalendarImport />;
}
