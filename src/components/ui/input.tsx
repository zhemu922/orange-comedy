"use client";

import { forwardRef, type InputHTMLAttributes, type Ref } from "react";
import { useIMESafeDomControl } from "@/components/ui/ime-safe-value";

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className = "", value, defaultValue, onChange, onCompositionStart, onCompositionEnd, ...props },
  ref,
) {
  const controlClass = props.type === "checkbox" ? "ui-checkbox" : "ui-input";
  const skipIme =
    props.type === "checkbox" ||
    props.type === "radio" ||
    props.type === "file" ||
    props.type === "range" ||
    props.type === "number";
  const isControlled = value !== undefined && !skipIme;
  const ime = useIMESafeDomControl(
    isControlled ? value : undefined,
    onChange,
    ref as Ref<HTMLInputElement | HTMLTextAreaElement | null>,
  );

  const edgeImeProps = skipIme
    ? {}
    : {
        spellCheck: false as const,
        autoCorrect: "off",
        autoCapitalize: "off",
      };

  if (!isControlled) {
    return (
      <input
        ref={ref}
        className={`${controlClass} ${className}`.trim()}
        value={value}
        defaultValue={defaultValue}
        onChange={onChange}
        onCompositionStart={onCompositionStart}
        onCompositionEnd={onCompositionEnd}
        {...edgeImeProps}
        {...props}
      />
    );
  }

  return (
    <input
      ref={ime.ref as Ref<HTMLInputElement>}
      className={`${controlClass} ${className}`.trim()}
      defaultValue={ime.defaultValue}
      onChange={ime.onChange}
      onCompositionStart={(event) => {
        ime.onCompositionStart();
        onCompositionStart?.(event);
      }}
      onCompositionEnd={(event) => {
        ime.onCompositionEnd(event);
        onCompositionEnd?.(event);
      }}
      {...edgeImeProps}
      {...props}
    />
  );
});
