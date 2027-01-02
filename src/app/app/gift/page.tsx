import type { Metadata } from "next";
import { GiftPro } from "@/components/app/GiftPro";
import "./gift.css";

export const metadata: Metadata = { title: "Give Pro" };

export default function GiftPage() {
  return <GiftPro />;
}
