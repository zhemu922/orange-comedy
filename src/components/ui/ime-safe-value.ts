"use client";

import {
  type ChangeEvent,
  type CompositionEvent,
  type InputHTMLAttributes,
  type Ref,
  type TextareaHTMLAttributes,
  useCallback,
  useEffect,
  useRef,
} from "react";

type InputChangeHandler = InputHTMLAttributes<HTMLInputElement>["onChange"];
type TextareaChangeHandler = TextareaHTMLAttributes<HTMLTextAreaElement>["onChange"];

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(value);
    return;
  }
  (ref as { current: T | null }).current = value;
}

function toExternalString(value: string | number | readonly string[] | undefined) {
  if (value == null) return "";
  if (Array.isArray(value)) return value.join(",");
  return String(value);
}

function emitChange(
  onChange: InputChangeHandler | TextareaChangeHandler | undefined,
  element: HTMLInputElement | HTMLTextAreaElement,
  nativeEvent: Event,
) {
  if (!onChange) return;
  onChange({
    target: element,
    currentTarget: element,
    type: "change",
    bubbles: true,
    cancelable: false,
    defaultPrevented: false,
    eventPhase: Event.AT_TARGET,
    isTrusted: nativeEvent.isTrusted,
    nativeEvent,
    preventDefault() {},
    isDefaultPrevented: () => false,
    stopPropagation() {},
    isPropagationStopped: () => false,
    persist() {},
    timeStamp: nativeEvent.timeStamp,
  } as never);
}

/**
 * Keep the field uncontrolled in the DOM. Parent `value` is applied only when it
 * changes externally and IME composition is idle. Avoids Windows CJK IME breakage
 * from controlled `value` rewrites during composition.
 */
export function useIMESafeDomControl(
  value: string | number | readonly string[] | undefined,
  onChange: InputChangeHandler | TextareaChangeHandler | undefined,
  forwardedRef?: Ref<HTMLInputElement | HTMLTextAreaElement | null>,
) {
  const elementRef = useRef<HTMLInputElement | HTMLTextAreaElement | null>(null);
  const composingRef = useRef(false);
  const lastEmittedRef = useRef(toExternalString(value));
  const externalValue = toExternalString(value);

  useEffect(() => {
    if (composingRef.current) return;
    if (externalValue === lastEmittedRef.current) return;
    lastEmittedRef.current = externalValue;
    const node = elementRef.current;
    if (node && node.value !== externalValue) {
      node.value = externalValue;
    }
  }, [externalValue]);

  const setRefs = useCallback(
    (node: HTMLInputElement | HTMLTextAreaElement | null) => {
      elementRef.current = node;
      assignRef(forwardedRef, node);
    },
    [forwardedRef],
  );

  function handleChange(event: ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (composingRef.current) return;
    lastEmittedRef.current = event.currentTarget.value;
    onChange?.(event as never);
  }

  function handleCompositionStart() {
    composingRef.current = true;
  }

  function handleCompositionEnd(event: CompositionEvent<HTMLInputElement | HTMLTextAreaElement>) {
    composingRef.current = false;
    lastEmittedRef.current = event.currentTarget.value;
    emitChange(onChange, event.currentTarget, event.nativeEvent);
  }

  return {
    ref: setRefs,
    defaultValue: externalValue,
    onChange: handleChange,
    onCompositionStart: handleCompositionStart,
    onCompositionEnd: handleCompositionEnd,
  };
}
