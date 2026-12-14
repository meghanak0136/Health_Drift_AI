import { QueryClient } from "@tanstack/react-query";
import { createRouter, type ParsedLocation } from "@tanstack/react-router";
import { routeTree } from "./routeTree.gen";
import { getDashboardScrollPosition, getHistoryEntryKey } from "./lib/dashboard-scroll-restoration";

export const getRouter = () => {
  const queryClient = new QueryClient();

  const router = createRouter({
    routeTree,
    context: { queryClient },
    scrollRestoration: ({ location }) => {
      if (location.pathname !== "/dashboard") return true;

      const historyKey = getHistoryEntryKey(location.state);
      return !historyKey || getDashboardScrollPosition(historyKey) === undefined;
    },
    getScrollRestorationKey: (location: ParsedLocation) =>
      location.pathname === "/dashboard"
        ? location.pathname
        : (location.state.key ?? location.pathname),
    defaultPreloadStaleTime: 0,
  });

  return router;
};
