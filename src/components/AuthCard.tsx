import type { ReactNode } from 'react';
import { BuddyPlayLogo } from './BuddyPlayLogo';

type AuthCardProps = {
  titleId: string;
  eyebrow: string;
  title: string;
  lede: string;
  children: ReactNode;
};

export function AuthCard({ titleId, eyebrow, title, lede, children }: AuthCardProps) {
  return (
    <main className="pd-home pd-setup bp-page flex min-h-dvh items-center justify-center px-5 py-10 sm:px-8">
      <section className="pd-setup-card bp-enter w-full max-w-md" aria-labelledby={titleId}>
        <div className="text-center">
          <div className="flex justify-center">
            <BuddyPlayLogo className="items-center" />
          </div>
          <span className="pd-eyebrow mt-7">
            <span aria-hidden="true" className="pd-eyebrow-dot" />
            {eyebrow}
          </span>
          <h1 id={titleId} className="pd-setup-title mt-4">
            {title}
          </h1>
          <p className="pd-setup-lede mx-auto mt-3 max-w-sm">{lede}</p>
        </div>
        <div className="mt-7">{children}</div>
      </section>
    </main>
  );
}
