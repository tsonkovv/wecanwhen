"use client";
/**
 * Where a split bill opens as a receipt to share (WCW-228). It stands in the app's layout, so the
 * message after adding a cost can open it too. The sheet loads the first time it is wanted; with
 * no connection by then it says so, and the next tap tries again.
 */
import { useEffect, useRef, useState, type ComponentType } from "react";
import { showToast } from "@/components/ui/toast";
import { tr } from "@/lib/i18n";
import { connectReceipt, type ReceiptOf } from "@/lib/receipt";

export interface ReceiptSheetProps { of: ReceiptOf; isOpen: boolean; onClose: () => void }

export function Receipt() {
  const [Sheet, setSheet] = useState<ComponentType<ReceiptSheetProps> | null>(null);
  const [of, setOf] = useState<ReceiptOf | null>(null);
  const [isOpen, setOpen] = useState(false);
  const after = useRef<(() => void) | undefined>(undefined);
  useEffect(() => {
    connectReceipt((next, then) => {
      import("./ReceiptSheet").then(
        (m) => { after.current = then; setSheet(() => m.ReceiptSheet); setOf(next); setOpen(true); },
        () => { showToast({ body: tr("Couldn’t make the picture on this device.") }); then?.(); },
      );
    });
    return () => connectReceipt(null);
  }, []);
  const close = () => {
    setOpen(false);
    after.current?.();
    after.current = undefined;
  };
  return Sheet && of ? <Sheet of={of} isOpen={isOpen} onClose={close} /> : null;
}
