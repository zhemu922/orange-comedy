"use client";

import {
  forwardRef,
  useEffect,
  useRef,
  type FormEvent,
  type HTMLAttributes,
  type KeyboardEvent,
  type Ref,
} from "react";

export type TextareaProps = Omit<
  HTMLAttributes<HTMLDivElement>,
  "onChange" | "children" | "dangerouslySetInnerHTML"
> & {
  value?: string;
  defaultValue?: string;
  name?: string;
  rows?: number;
  disabled?: boolean;
  readOnly?: boolean;
  placeholder?: string;
  maxLength?: number;
  /** Mimic textarea onChange: `event.target.value` is the plain text. */
  onChange?: (event: { target: { value: string }; currentTarget: { value: string } }) => void;
};

function assignRef<T>(ref: Ref<T> | undefined, value: T | null) {
  if (!ref) return;
  if (typeof ref === "function") {
    ref(value);
    return;
  }
  (ref as { current: T | null }).current = value;
}

function readPlainText(node: HTMLElement) {
  return (node.innerText ?? "").replace(/\u00a0/g, " ").replace(/\n$/, "");
}

function emitChange(
  onChange: TextareaProps["onChange"],
  value: string,
  maxLength: number | undefined,
) {
  if (!onChange) return;
  const next = maxLength != null ? value.slice(0, maxLength) : value;
  onChange({ target: { value: next }, currentTarget: { value: next } });
}

/**
 * Multiline field implemented with contenteditable.
 * Edge on this app breaks Windows CJK IME inside native <textarea> even with
 * writingsuggestions="off"; <input> and contenteditable remain usable.
 */
export const Textarea = forwardRef<HTMLDivElement, TextareaProps>(function Textarea(
  {
    className = "",
    value,
    defaultValue,
    onChange,
    name,
    rows = 3,
    disabled = false,
    readOnly = false,
    placeholder,
    maxLength,
    onKeyDown,
    onBlur,
    onCompositionStart,
    onCompositionEnd,
    id,
    ...props
  },
  ref,
) {
  const isControlled = value !== undefined;
  const editorRef = useRef<HTMLDivElement | null>(null);
  const hiddenRef = useRef<HTMLTextAreaElement | null>(null);
  const composingRef = useRef(false);
  const lastEmittedRef = useRef(isControlled ? String(value) : String(defaultValue ?? ""));
  const seededRef = useRef(false);

  useEffect(() => {
    const node = editorRef.current;
    if (!node || seededRef.current) return;
    seededRef.current = true;
    const initial = isControlled ? String(value) : String(defaultValue ?? "");
    if (initial) node.innerText = initial;
    node.dataset.empty = initial ? "false" : "true";
    if (hiddenRef.current) hiddenRef.current.value = initial;
  }, [defaultValue, isControlled, value]);

  useEffect(() => {
    if (!isControlled) return;
    if (composingRef.current) return;
    const external = String(value);
    if (external === lastEmittedRef.current) return;
    lastEmittedRef.current = external;
    const node = editorRef.current;
    if (node && readPlainText(node) !== external) {
      node.innerText = external;
      node.dataset.empty = external ? "false" : "true";
    }
    if (hiddenRef.current) hiddenRef.current.value = external;
  }, [isControlled, value]);

  function syncFromEditor(node: HTMLDivElement) {
    let next = readPlainText(node);
    if (maxLength != null && next.length > maxLength) {
      next = next.slice(0, maxLength);
      node.innerText = next;
    }
    lastEmittedRef.current = next;
    node.dataset.empty = next ? "false" : "true";
    if (hiddenRef.current) hiddenRef.current.value = next;
    emitChange(onChange, next, maxLength);
  }

  function setEditorRef(node: HTMLDivElement | null) {
    editorRef.current = node;
    assignRef(ref, node);
  }

  return (
    <div className="ui-textarea-shell">
      <div
        {...props}
        ref={setEditorRef}
        id={id}
        role="textbox"
        aria-multiline="true"
        aria-disabled={disabled || undefined}
        aria-readonly={readOnly || undefined}
        aria-placeholder={placeholder}
        data-placeholder={placeholder || undefined}
        data-empty={lastEmittedRef.current ? "false" : "true"}
        data-rows={rows}
        contentEditable={!(disabled || readOnly)}
        suppressContentEditableWarning
        // Keep caller classNames on the editable surface (not the shell) so
        // existing .aui-composer-input / .ai-edit-prompt / .ui-textarea rules match.
        className={`ui-textarea ui-textarea-editable ${className}`.trim()}
        {...{ writingsuggestions: "off" }}
        spellCheck={false}
        onCompositionStart={(event) => {
          composingRef.current = true;
          onCompositionStart?.(event);
        }}
        onCompositionEnd={(event) => {
          composingRef.current = false;
          syncFromEditor(event.currentTarget);
          onCompositionEnd?.(event);
        }}
        onInput={(event: FormEvent<HTMLDivElement>) => {
          if (composingRef.current) return;
          syncFromEditor(event.currentTarget);
        }}
        onBlur={(event) => {
          if (!composingRef.current) syncFromEditor(event.currentTarget);
          onBlur?.(event);
        }}
        onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
          onKeyDown?.(event);
        }}
      />
      {name ? (
        <textarea
          ref={hiddenRef}
          name={name}
          defaultValue={lastEmittedRef.current}
          hidden
          readOnly
          tabIndex={-1}
          aria-hidden="true"
        />
      ) : null}
    </div>
  );
});
