import React from "react";
import { usePrivilegesAnswer } from "../functions/privileges";

type Notice = {
  title: string;
  /** Completes "Only the person running this app can see ...". */
  what: string;
  /** Where the page around it gives no padding. */
  className?: string;
};

/** What someone on a share link gets in place of a page about the owner's machine. */
export const OwnerNotice = ({ title, what, className = "" }: Notice) => (
  <div className={`flex w-full max-w-2xl flex-col gap-4 ${className}`}>
    <h2 className="text-lg font-semibold">{title}</h2>
    <p className="text-sm">You are on a shared link. Only the person running this app can see {what}.</p>
  </div>
);

/**
 * A page about the owner's machine. Someone on a share link is only told that it
 * is the owner's: the page is not loaded for them, as the server would refuse
 * what it asks (react_ui_backend/privileged.go).
 */
export const OwnerOnly = ({ title, what, children }: Notice & { children: React.ReactNode }) => {
  // Asked first, so that nothing is requested for a visitor.
  const answer = usePrivilegesAnswer();

  if (!answer) return null;
  if (!answer.privileges?.visitor) return <>{children}</>;
  return <OwnerNotice title={title} what={what} />;
};
