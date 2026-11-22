import { forwardRef, type InputHTMLAttributes } from "react";

export type InputProps = InputHTMLAttributes<HTMLInputElement>;

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { className = "", ...props },
  ref,
) {
  const controlClass = props.type === "checkbox" ? "ui-checkbox" : "ui-input";

  return <input ref={ref} className={`${controlClass} ${className}`.trim()} {...props} />;
});
