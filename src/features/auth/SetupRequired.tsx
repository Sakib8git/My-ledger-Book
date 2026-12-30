import { Settings2 } from 'lucide-react';

/** Shown when the Firebase web configuration is missing from .env.local. */
export function SetupRequired({ missing }: { missing: string[] }) {
  return (
    <div className="grid min-h-dvh place-items-center px-4 py-10">
      <div className="card w-full max-w-lg p-8">
        <span className="grid size-12 place-items-center rounded-2xl bg-teal/10 text-teal ring-1 ring-teal/20">
          <Settings2 className="size-6" aria-hidden />
        </span>
        <h1 className="mt-5 font-display text-2xl font-bold tracking-tight text-fg">Finish connecting Ledger Book</h1>
        <p className="mt-2 text-sm leading-relaxed text-fg-2">
          The app needs its Firebase configuration. Add these values to <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-fg">.env.local</code>{' '}
          in the project folder, then restart <code className="rounded bg-white/[0.06] px-1.5 py-0.5 text-fg">npm run dev</code>:
        </p>
        <ul className="mt-4 space-y-1.5">
          {missing.map((name) => (
            <li key={name} className="num rounded-lg border border-line bg-white/[0.03] px-3 py-2 text-[13px] text-fg">
              {name}
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[13px] text-fg-3">The README explains where each value comes from.</p>
      </div>
    </div>
  );
}
