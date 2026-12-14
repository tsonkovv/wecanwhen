"use client";
import type { ReactNode } from "react";
import { Dialog, DialogHeader } from "@astryxdesign/core/Dialog";

/** App dialog on Astryx Dialog: focus handling, Escape and backdrop dismissal built in. */
export function Modal({ open, onClose, title, children }: { open: boolean; onClose: () => void; title: string; children: ReactNode }) {
  return (
    <Dialog isOpen={open} onOpenChange={(o) => !o && onClose()} width="min(520px, calc(100vw - 24px))" purpose="form" padding={5}>
      <DialogHeader title={title} onOpenChange={(o) => !o && onClose()} />
      {open && <div className="sheet-body">{children}</div>}
    </Dialog>
  );
}
