import { ContactPage, contactMetadata } from "@/components/landing/ContactPage";

// WCW-264: in English; the other languages are in src/app/[lang]/contact.
export const metadata = contactMetadata("en");

export default function Contact() {
  return <ContactPage lang="en" />;
}
