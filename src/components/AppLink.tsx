"use client";

import NextLink from "next/link";
import { useState, type ComponentProps } from "react";
import { isAutomatedVisitor } from "../utils/automatedAgent";

// Lists and hidden menus navigate on click. Explicit null opts core shortcuts
// into Next's automatic prefetch only after pointer or keyboard intent.
export default function AppLink(props: ComponentProps<typeof NextLink>) {
  if (props.prefetch === null) return <IntentLink {...props} />;
  return <NextLink {...props} prefetch={props.prefetch === true && !isAutomatedVisitor()} />;
}

function IntentLink(props: ComponentProps<typeof NextLink>) {
  const [target, setTarget] = useState<typeof props.href>();
  return <NextLink
    {...props}
    prefetch={target === props.href && !isAutomatedVisitor() ? null : false}
    onMouseEnter={event => {
      props.onMouseEnter?.(event);
      if (!event.defaultPrevented) setTarget(props.href);
    }}
    onFocus={event => {
      props.onFocus?.(event);
      if (!event.defaultPrevented) setTarget(props.href);
    }}
  />;
}
