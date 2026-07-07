"use client";

/**
 * Non-blocking nudge for the existing-visitor data problem: a live site can
 * already have real galaxies sitting in a visitor's browser storage. This
 * never gates viewing or creating — it only offers to make local data
 * permanent, either by signing in or (once signed in) by importing it.
 */

import { useState } from "react";
import { signIn } from "next-auth/react";

export function ClaimBanner({
  count,
  signedIn,
  onImport,
}: {
  count: number;
  signedIn: boolean;
  /** Import already-signed-in local records; resolves once done. */
  onImport: () => Promise<void>;
}) {
  const [dismissed, setDismissed] = useState(false);
  const [busy, setBusy] = useState(false);

  if (dismissed || count === 0) return null;

  return (
    <div className="claim-banner">
      <div>
        Found {count} sound{count === 1 ? "" : "s"} from this browser
        {signedIn ? " not yet in your account." : " — sign in to keep them forever."}
      </div>
      <div className="actions">
        <button
          className="pill ghost small"
          disabled={busy}
          onClick={async () => {
            if (signedIn) {
              setBusy(true);
              await onImport().finally(() => setBusy(false));
              setDismissed(true);
            } else {
              signIn();
            }
          }}
        >
          {busy ? "adding…" : signedIn ? "add them" : "sign in"}
        </button>
        <button className="pill ghost small" onClick={() => setDismissed(true)}>
          not now
        </button>
      </div>
    </div>
  );
}
