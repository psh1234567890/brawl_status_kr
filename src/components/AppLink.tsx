"use client";

import NextLink from "next/link";
import type { ComponentProps } from "react";
import { isAutomatedVisitor } from "../utils/automatedAgent";

/**
 * next/link for every in-app link. Crawlers run the page but never navigate, so a prefetch
 * made for one is a server render nobody uses; visitors keep the default prefetching.
 * The prefetch prop is not part of the markup, so the server and the browser still agree.
 */
export default function AppLink(props: ComponentProps<typeof NextLink>) {
  return <NextLink {...props} prefetch={isAutomatedVisitor() ? false : props.prefetch} />;
}
