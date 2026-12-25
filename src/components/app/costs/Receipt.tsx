"use client";
/**
 * Where a split bill opens as a receipt to share (WCW-228). It stands in the app's layout, so the
 * message after adding a cost can open it too. The sheet loads the first time it is wanted; with
 * no connection by then it says so, and the next tap tries again.
 */
import { useEffect, useState, type ComponentType } from "react";
import { showToast } from "@/components/ui/toast";
import { tr } from "@/lib/i18n";
import { connectReceipt, type ReceiptOf } from "@/lib/receipt";

export interface ReceiptSheetProps { of: ReceiptOf; isOpen: boolean; onClose: () => void }

export function Receipt() {
  const [Sheet, setSheet] = useState<ComponentType<ReceiptSheetProps> | null>(null);
  const [of, setOf] = useState<ReceiptOf | null>(null);
  const [isOpen, setOpen] = useState(false);
  useEffect(() => {
    connectReceipt((next) => {
      import("./ReceiptSheet").then(
        (m) => { setSheet(() => m.ReceiptSheet); setOf(next); setOpen(true); },
        () => showToast({ body: tr("Couldn’t make the picture on this device.") }),
      );
    });
    return () => connectReceipt(null);
  }, []);
  return Sheet && of ? <Sheet of={of} isOpen={isOpen} onClose={() => setOpen(false)} /> : null;
}
