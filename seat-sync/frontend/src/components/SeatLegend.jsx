export function SeatLegend() {
  const items = [
    {
      label: 'Available',
      dotClass: 'border-emerald-500/50 bg-emerald-500/15',
    },
    {
      label: 'Selected',
      dotClass: 'border-purple-400 bg-purple-600',
    },
    {
      label: 'Held by You',
      dotClass: 'border-amber-400 bg-amber-500/25',
    },
    {
      label: 'Held by Other',
      dotClass: 'border-orange-500/40 bg-orange-500/15',
    },
    {
      label: 'Sold',
      dotClass: 'border-rose-500/30 bg-rose-950/60',
    },
  ];

  return (
    <div className="flex flex-wrap items-center justify-center gap-x-5 gap-y-2 rounded-xl border border-white/10 bg-midnight-900/70 px-4 py-3 text-xs text-slate-300">
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-2">
          <span className={`h-4 w-4 rounded border ${item.dotClass}`} aria-hidden="true" />
          <span>{item.label}</span>
        </div>
      ))}
    </div>
  );
}
