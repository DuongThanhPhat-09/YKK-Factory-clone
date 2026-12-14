import type { ReactNode } from 'react';

/** A page in place of the 3D view. */
export function Sheet({
  title,
  right,
  children,
}: {
  title: string;
  right?: ReactNode;
  children?: ReactNode;
}) {
  return (
    <div className="h-full overflow-y-auto px-5 py-4">
      <div className="mx-auto max-w-[1300px]">
        <header className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-semibold">{title}</h2>
          {right && <div className="flex max-w-full flex-wrap items-center gap-2">{right}</div>}
        </header>
        {children}
      </div>
    </div>
  );
}
