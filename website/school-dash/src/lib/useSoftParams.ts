"use client";
import { useCallback, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";

/**
 * The page's query string as page state. `replace(url)` rewrites the address in place with the History API,
 * so switching a tab or a filter only swaps the content: there is no route navigation and no page load.
 * A real navigation to the page (a link, back or forward) still wins and resets the state.
 */
export function useSoftParams(): [URLSearchParams, (url: string) => void] {
  const routed = useSearchParams().toString();
  const [state, setState] = useState({ routed, query: routed });
  if (state.routed !== routed) setState({ routed, query: routed });
  const query = state.routed !== routed ? routed : state.query;
  const params = useMemo(() => new URLSearchParams(query), [query]);
  const replace = useCallback((url: string) => {
    window.history.replaceState(null, "", url);
    setState({ routed, query: (url.split("#")[0].split("?")[1] ?? "") });
  }, [routed]);
  return [params, replace];
}
