import { forwardRef, type AnchorHTMLAttributes, type ButtonHTMLAttributes } from "react";

export type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "default" | "secondary" | "outline" | "ghost" | "destructive" | "link";
  size?: "default" | "sm" | "lg" | "icon";
  unstyled?: boolean;
};

const variantClasses: Record<NonNullable<ButtonProps["variant"]>, string> = {
  default: "ui-button-default",
  secondary: "ui-button-secondary",
  outline: "ui-button-outline",
  ghost: "ui-button-ghost",
  destructive: "ui-button-destructive",
  link: "ui-button-link",
};

const sizeClasses: Record<NonNullable<ButtonProps["size"]>, string> = {
  default: "ui-button-size-default",
  sm: "ui-button-size-sm",
  lg: "ui-button-size-lg",
  icon: "ui-button-size-icon",
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { className = "", variant, size, unstyled = Boolean(className) && !variant, ...props },
  ref,
) {
  const classes = [
    "ui-button",
    unstyled ? "" : variant ? variantClasses[variant] : variantClasses.default,
    unstyled ? "" : size ? sizeClasses[size] : sizeClasses.default,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return (
    <button
      ref={ref}
      className={classes}
      data-unstyled={unstyled ? "true" : undefined}
      {...props}
    />
  );
});

export type ButtonLinkProps = AnchorHTMLAttributes<HTMLAnchorElement> & {
  variant?: ButtonProps["variant"];
  size?: ButtonProps["size"];
};

export const ButtonLink = forwardRef<HTMLAnchorElement, ButtonLinkProps>(function ButtonLink(
  { className = "", variant, size, ...props },
  ref,
) {
  const classes = [
    "ui-button",
    variant ? variantClasses[variant] : className ? "" : variantClasses.default,
    size ? sizeClasses[size] : className ? "" : sizeClasses.default,
    className,
  ]
    .filter(Boolean)
    .join(" ");

  return <a ref={ref} className={classes} {...props} />;
});
