import type { Metadata } from "next";
import { ProContent } from "./ProContent";

export const metadata: Metadata = { title: "Pro" };

export default function ProPage() {
  return <ProContent />;
}
