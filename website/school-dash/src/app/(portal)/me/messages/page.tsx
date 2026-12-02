"use client";
import { Suspense } from "react";
import { LoadingSkeleton } from "@/components/ui";
import { MessagesView } from "@/features/portal/messages/MessagesView";

// ?thread= is read on the client so the page stays static
export default function Page() { return <Suspense fallback={<LoadingSkeleton variant="page" label="Loading messages…" />}><MessagesView /></Suspense>; }
