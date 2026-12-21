/**
 * Dashboard links live in the URL hash: "#inventory" opens a tab and
 * "#inventory?plan=3&item=264" opens one recommendation inside it.
 */
export function hashTab(): string {
  return window.location.hash.replace(/^#/, "").split("?")[0];
}

export function hashParams(): URLSearchParams {
  if (typeof window === "undefined") return new URLSearchParams();
  const hash = window.location.hash.replace(/^#/, "");
  const i = hash.indexOf("?");
  return new URLSearchParams(i >= 0 ? hash.slice(i + 1) : "");
}

/** Opens one plan item in the Inventory tab. */
export function openPlanItem(planId: number, itemId: number) {
  window.location.hash = `inventory?plan=${planId}&item=${itemId}`;
}

/** Drops item parameters from the hash without triggering navigation. */
export function clearHashParams() {
  const tab = hashTab();
  history.replaceState(
    null,
    "",
    `${window.location.pathname}${window.location.search}${tab ? `#${tab}` : ""}`,
  );
}
