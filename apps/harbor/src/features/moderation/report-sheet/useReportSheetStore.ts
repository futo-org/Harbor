import { create } from 'zustand';

export const useReportSheetStore = create<{
  /** Kept after closing so the native dismiss animation has content. */
  eventId: string | null;
  open: boolean;
  openFor: (eventId: string) => void;
  close: () => void;
}>((set) => ({
  eventId: null,
  open: false,
  openFor: (eventId) => set({ eventId, open: true }),
  close: () => set({ open: false }),
}));
