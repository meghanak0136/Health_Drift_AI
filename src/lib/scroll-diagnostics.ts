type ScrollDiagnosticContext = {
  fromPath?: string;
  toPath?: string;
  pathname?: string;
  historyKey?: string;
  savedScrollY?: number;
};

export function logScrollDiagnostic(event: string, context: ScrollDiagnosticContext = {}) {
  if (!import.meta.env.DEV || typeof window === "undefined") return;

  const historyState = window.history.state as {
    key?: string;
    __TSR_key?: string;
  } | null;
  const scrollHeight = document.documentElement.scrollHeight;

  console.debug("[scroll-restoration-diagnostic]", {
    timestamp: new Date().toISOString(),
    elapsedMs: Math.round(performance.now()),
    event,
    ...context,
    currentPathname: window.location.pathname,
    destinationPathname: context.toPath ?? context.pathname ?? null,
    scrollY: window.scrollY,
    documentElementScrollHeight: scrollHeight,
    bodyScrollHeight: document.body.scrollHeight,
    innerHeight: window.innerHeight,
    maxScrollY: Math.max(0, scrollHeight - window.innerHeight),
    historyState: {
      key: historyState?.key ?? null,
      __TSR_key: historyState?.__TSR_key ?? null,
    },
  });
}
