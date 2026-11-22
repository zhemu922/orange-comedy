"use client";

import * as CollapsiblePrimitive from "@radix-ui/react-collapsible";
import { Children, forwardRef, type ComponentPropsWithoutRef, type ElementRef } from "react";

export const Collapsible = forwardRef<
  ElementRef<typeof CollapsiblePrimitive.Root>,
  ComponentPropsWithoutRef<typeof CollapsiblePrimitive.Root>
>(function Collapsible({ className = "", children, ...props }, ref) {
  const items = Children.toArray(children);
  const [trigger, ...content] = items;

  return (
    <CollapsiblePrimitive.Root
      ref={ref}
      className={`ui-collapsible-root ${className}`.trim()}
      data-slot="collapsible"
      {...props}
    >
      {trigger}
      <CollapsiblePrimitive.Content
        className="ui-collapsible-content"
        data-slot="collapsible-content"
      >
        {content}
      </CollapsiblePrimitive.Content>
    </CollapsiblePrimitive.Root>
  );
});

export const CollapsibleTrigger = forwardRef<
  ElementRef<typeof CollapsiblePrimitive.Trigger>,
  ComponentPropsWithoutRef<typeof CollapsiblePrimitive.Trigger>
>(function CollapsibleTrigger({ className = "", ...props }, ref) {
  return (
    <CollapsiblePrimitive.Trigger
      ref={ref}
      className={`ui-collapsible-trigger ${className}`.trim()}
      data-slot="collapsible-trigger"
      {...props}
    />
  );
});

export const CollapsibleContent = forwardRef<
  ElementRef<typeof CollapsiblePrimitive.Content>,
  ComponentPropsWithoutRef<typeof CollapsiblePrimitive.Content>
>(function CollapsibleContent({ className = "", ...props }, ref) {
  return (
    <CollapsiblePrimitive.Content
      ref={ref}
      className={`ui-collapsible-content ${className}`.trim()}
      data-slot="collapsible-content"
      {...props}
    />
  );
});
