import type { Metadata } from "next";
import { NotificationSettings } from "@/components/app/NotificationSettings";

export const metadata: Metadata = { title: "Notifications" };

export default function NotificationsPage() {
  return <NotificationSettings />;
}
