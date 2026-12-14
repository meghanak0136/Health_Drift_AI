type HistoryStateWithKey = {
  key?: string;
  __TSR_key?: string;
};

const dashboardScrollPositions = new Map<string, number>();

export function getHistoryEntryKey(state: HistoryStateWithKey): string | undefined {
  return state.__TSR_key ?? state.key;
}

export function saveDashboardScrollPosition(historyKey: string, scrollY: number) {
  if (Number.isFinite(scrollY)) {
    dashboardScrollPositions.set(historyKey, Math.max(0, scrollY));
  }
}

export function getDashboardScrollPosition(historyKey: string): number | undefined {
  return dashboardScrollPositions.get(historyKey);
}

export function clearDashboardScrollPosition(historyKey: string) {
  dashboardScrollPositions.delete(historyKey);
}
