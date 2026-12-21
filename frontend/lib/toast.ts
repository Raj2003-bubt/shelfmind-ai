/** A tiny notification bus: any component can announce a finished action. */
export type ToastTone = "done" | "warn";
export interface Toast {
  id: number;
  title: string;
  detail?: string;
  tone: ToastTone;
}

const EVENT = "shelfmind:toast";
let next = 1;

export function toast(
  title: string,
  detail?: string,
  tone: ToastTone = "done",
) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(
    new CustomEvent<Toast>(EVENT, {
      detail: { id: next++, title, detail, tone },
    }),
  );
}

export function onToast(listener: (t: Toast) => void): () => void {
  const handler = (e: Event) => listener((e as CustomEvent<Toast>).detail);
  window.addEventListener(EVENT, handler);
  return () => window.removeEventListener(EVENT, handler);
}
