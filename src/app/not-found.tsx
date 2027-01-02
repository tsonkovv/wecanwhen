import type { Metadata } from "next";
import { LegalPage } from "@/components/landing/LegalPage";
import { NotFoundText } from "@/components/NotFoundText";

export const metadata: Metadata = { title: "Page not found", robots: { index: false, follow: true } };

/** Branded 404 for unknown links (static export writes it to 404.html). */
export default function NotFound() {
  return (
    <LegalPage title={<NotFoundText part="title" />}>
      <NotFoundText part="body" />
    </LegalPage>
  );
}
