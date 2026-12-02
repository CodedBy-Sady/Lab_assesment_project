interface CorruptStorageBannerProps {
  visible: boolean;
  onDismiss: () => void;
}

export function CorruptStorageBanner({
  visible,
  onDismiss,
}: CorruptStorageBannerProps) {
  if (!visible) return null;

  return (
    <div
      role="alert"
      className="mb-6 flex flex-wrap items-start justify-between gap-3 rounded-lg border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <div>
        <p className="font-semibold">Stored data appeared corrupted</p>
        <p className="mt-0.5 text-amber-800">
          Your previous data could not be read cleanly and was backed up under{' '}
          <code className="rounded bg-amber-100 px-1 py-0.5 text-xs">
            pharmacyShelf.v1.corrupt
          </code>
          . The app started with an empty state so you can keep working safely.
        </p>
      </div>
      <button
        type="button"
        onClick={onDismiss}
        className="rounded-md border border-amber-400 bg-white px-2.5 py-1 text-xs font-medium text-amber-900 hover:bg-amber-100"
      >
        Dismiss warning
      </button>
    </div>
  );
}
