import { useRide } from '../context/RideContext.jsx';

export default function ToastBanner() {
  const { toast } = useRide();
  if (!toast) return null;

  const colors =
    toast.type === 'error'
      ? 'bg-red-600 text-white'
      : toast.type === 'success'
      ? 'bg-emerald-600 text-white'
      : 'bg-slate-900 text-white dark:bg-orange-500';

  return (
    <div
      role="status"
      aria-live="polite"
      className={`fixed bottom-20 md:bottom-6 right-4 z-50 max-w-sm rounded-2xl px-4 py-3 text-sm font-semibold shadow-xl transition-all ${colors}`}
    >
      {toast.message}
    </div>
  );
}
