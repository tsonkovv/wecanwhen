import { JoinPage } from "@/components/app/JoinPage";
import { inviteMetadata } from "@/lib/shareMeta";

/** /app/join#t=TOKEN: the token stays in the URL fragment, so it never reaches a server log. */
export const metadata = inviteMetadata("en");

export default function Join() {
  return <JoinPage />;
}
