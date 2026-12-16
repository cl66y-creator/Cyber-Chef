import { Loader2 } from "lucide-react";

/** Splash shown while the workbench JavaScript loads. Uses the full logo. */
export default function Loading() {
  return (
    <div className="splash" role="status" aria-live="polite">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/logo.png" alt="CyberChef logo" className="splash-logo" width={1123} height={533} />
      <p className="splash-text">
        <Loader2 size={16} className="animate-spin" aria-hidden="true" />
        Warming up the workbench…
      </p>
    </div>
  );
}
