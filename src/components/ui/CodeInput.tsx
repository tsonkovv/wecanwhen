"use client";
/**
 * One-time code input shown as separate boxes (Miller's law: the code reads in
 * small chunks) but backed by ONE real input, so paste, SMS/email autofill,
 * password managers and screen readers all work as with a plain field.
 * Postel's law: accepts "123 456", "123-456" or a whole pasted sentence and
 * keeps only the digits.
 * Motion (WCW-110): while a full code is being checked the boxes draw together into
 * one strip; a wrong code tips them over left to right like dominoes, then they stand
 * back up. CSS only, keyed off data attributes; reduced motion keeps the colours.
 */
import { useId, useRef, useState, type CSSProperties } from "react";
import "./code-input.css";
import { CODE_LENGTH } from "@/lib/cloud/config";

export function CodeInput({
  label,
  value,
  onChange,
  onComplete,
  length = CODE_LENGTH,
  maxLength = 10,
  isDisabled = false,
  isInvalid = false,
  describedBy,
  autoFocus = false,
}: {
  label: string;
  value: string;
  onChange: (digits: string) => void;
  /** Called once the code reaches `length` digits. */
  onComplete?: (digits: string) => void;
  length?: number;
  maxLength?: number;
  isDisabled?: boolean;
  isInvalid?: boolean;
  describedBy?: string;
  autoFocus?: boolean;
}) {
  const id = useId();
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const boxes = Math.max(length, Math.min(value.length + (value.length >= length ? 1 : 0), maxLength));
  const caret = Math.min(value.length, boxes - 1);
  // Group the code in two halves: 123 456 for six digits, 1234 5678 for the live eight.
  const split = length >= 6 && length % 2 === 0 ? length / 2 - 1 : -1;
  const checking = isDisabled && value.length >= length && !isInvalid;

  return (
    <div className="code-input" data-invalid={isInvalid || undefined} data-disabled={isDisabled || undefined} data-checking={checking || undefined} onClick={() => ref.current?.focus()}>
      <input
        ref={ref}
        id={id}
        className="code-input-real"
        aria-label={label}
        aria-invalid={isInvalid || undefined}
        aria-describedby={describedBy}
        inputMode="numeric"
        autoComplete="one-time-code"
        enterKeyHint="go"
        autoFocus={autoFocus}
        disabled={isDisabled}
        value={value}
        maxLength={maxLength + 6}
        onFocus={() => setFocused(true)}
        onBlur={() => setFocused(false)}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, "").slice(0, maxLength);
          onChange(digits);
          // Fires on every new full code, including a re-paste over a wrong one.
          if (digits.length === length && digits !== value) onComplete?.(digits);
        }}
      />
      <div className="code-input-boxes" aria-hidden="true">
        {Array.from({ length: boxes }, (_, i) => (
          <span key={i} className="code-input-box" style={{ "--i": i } as CSSProperties} data-split={(i === split && i < boxes - 1) || undefined} data-filled={i < value.length || undefined} data-active={(focused && i === caret) || undefined}>
            {value[i] ?? ""}
          </span>
        ))}
      </div>
    </div>
  );
}
