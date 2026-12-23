"use client";
/**
 * Astryx's confirm dialog, keeping its words while it leaves (WCW-219).
 *
 * Titles name the thing asked about ("Remove Jamie?"), and closing clears that thing, so the
 * dialog used to change to "Remove ?" while it faded away. What it says, and only that, stays
 * as it was; the actions are always the caller's latest.
 */
import { useState, type ComponentProps } from "react";
import { AlertDialog as AstryxAlertDialog } from "@astryxdesign/core/AlertDialog";

type Props = ComponentProps<typeof AstryxAlertDialog>;

export function AlertDialog(props: Props) {
  const { isOpen, title, description, actionLabel, cancelLabel, actionVariant } = props;
  const [said, setSaid] = useState({ title, description, actionLabel, cancelLabel, actionVariant });
  if (isOpen && (said.title !== title || said.description !== description || said.actionLabel !== actionLabel || said.cancelLabel !== cancelLabel || said.actionVariant !== actionVariant)) {
    setSaid({ title, description, actionLabel, cancelLabel, actionVariant });
  }
  return <AstryxAlertDialog {...props} {...(isOpen ? null : said)} />;
}
