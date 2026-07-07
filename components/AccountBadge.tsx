"use client";

/**
 * Top-right account UI. Renders unconditionally as its own sibling in
 * page.tsx (not nested inside Discoveries, which returns null when there
 * are zero discoveries — nesting would make this vanish for every brand-new
 * galaxy). Stacks above .discoveries, which is pushed down when this is present.
 */

import { useState } from "react";
import { signIn, signOut, useSession } from "next-auth/react";

export function AccountBadge() {
  const { data: session, status } = useSession();
  const [open, setOpen] = useState(false);

  if (status === "loading") return <div className="account-badge" />;

  if (!session?.user) {
    return (
      <div className="account-badge">
        <button className="pill ghost small" onClick={() => signIn()}>
          sign in
        </button>
      </div>
    );
  }

  const label = session.user.name || session.user.email || "you";

  return (
    <div className="account-badge">
      <button className="pill ghost small" onClick={() => setOpen((o) => !o)}>
        {label}
      </button>
      {open && (
        <div className="nav-panel account-menu">
          <button className="pill ghost small" onClick={() => signOut()}>
            sign out
          </button>
        </div>
      )}
    </div>
  );
}
