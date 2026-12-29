/**
 * What a shared picture is called (WCW-256). An iPhone shows no preview of a picture that comes from a web page, only a
 * file with its name (WebKit bug 255315), and a computer saves it under that name. So the name says what is on it.
 */
export function pictureName(about: string): string {
  // Not what a file system or a share sheet takes for a path, a drive or a hidden file, nor letters that can't be seen
  // (but the joiner that makes one emoji out of several).
  const name = about.replace(/(?:[\\/:*?"<>|\p{Cc}]|(?!\u200D)\p{Cf})+/gu, " ").replace(/\s+/g, " ").trim();
  const short = [...name].slice(0, 60).join("").replace(/^[.\s]+|[.\s]+$/g, "");
  return `${short || "WeCanWhen"}.png`;
}
