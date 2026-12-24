const KEY = 'zonenplaner.plan';

/** Keeps the plan while the tab is open, so it survives a visit to the other pages. */
export function savePlan(plan) {
  try {
    sessionStorage.setItem(KEY, JSON.stringify(plan));
  } catch (error) {
    console.warn('Plan could not be stored', error);
  }
}

export function loadPlan() {
  try {
    return JSON.parse(sessionStorage.getItem(KEY)) ?? undefined;
  } catch {
    return undefined;
  }
}
