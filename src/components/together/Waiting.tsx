/**
 * Three dots while the script arrives. No word: this is in the HTML that search engines and
 * messengers read, and "Loading…" there reads as the page's content (WCW-213).
 */
export function Waiting() {
  return <span className="ft-dots" aria-hidden="true"><i /><i /><i /></span>;
}
