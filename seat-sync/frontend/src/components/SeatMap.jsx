import { useMemo, useState } from 'react';
import { formatINR } from '../services/api';

const SECTION_META = [
  {
    name: 'VIP',
    rows: ['A', 'B'],
    subtitle: 'Front-of-Stage • Priority Entry',
    badgeClass: 'text-purple-200 border-purple-500/40 bg-purple-500/15',
  },
  {
    name: 'Premium',
    rows: ['C', 'D', 'E'],
    subtitle: 'Elevated Center Acoustics',
    badgeClass: 'text-indigo-200 border-indigo-500/40 bg-indigo-500/15',
  },
  {
    name: 'Standard',
    rows: ['F', 'G', 'H'],
    subtitle: 'Main Arena Bowl',
    badgeClass: 'text-cyan-200 border-cyan-500/35 bg-cyan-500/10',
  },
];

export function SeatMap({
  seats,
  selectedIds,
  onToggleSeat,
  maxSeats,
  activeCategory = 'ALL',
}) {
  const [hoveredSeat, setHoveredSeat] = useState(null);

  const seatsByRow = useMemo(() => {
    const map = new Map();
    for (const seat of seats) {
      if (!map.has(seat.rowNumber)) {
        map.set(seat.rowNumber, []);
      }
      map.get(seat.rowNumber).push(seat);
    }
    return map;
  }, [seats]);

  const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

  const visibleSections =
    activeCategory === 'ALL'
      ? SECTION_META
      : SECTION_META.filter((s) => s.name === activeCategory);

  const getSeatStateLabel = (seat) => {
    if (seat.status === 'SOLD') return 'Sold';
    if (seat.status === 'HELD' && seat.heldByCurrentUser) return 'Held by You';
    if (seat.status === 'HELD') return 'Held by Another Customer';
    if (selectedSet.has(seat.id)) return 'Selected';
    return 'Available';
  };

  return (
    <div className="rounded-2xl border border-white/10 bg-midnight-900/85 p-4 sm:p-6 shadow-2xl">
      {/* Stage Visualization */}
      <div className="mb-6 flex flex-col items-center">
        <div className="relative w-full max-w-2xl overflow-hidden rounded-b-[2rem] border border-purple-400/40 bg-gradient-to-b from-purple-600/35 via-indigo-600/20 to-midnight-900/40 py-4 text-center shadow-[0_14px_40px_-10px_rgba(147,51,234,0.45)]">
          <span className="block text-[11px] font-bold uppercase tracking-[0.32em] text-purple-200">
            Main Stage • 360° Laser &amp; Acoustic Deck
          </span>
          <span className="mt-0.5 block text-[11px] text-slate-400">
            All rows face directly toward the performance stage
          </span>
        </div>
      </div>

      {/* Live Hover / Focus Seat Inspector */}
      <div
        aria-live="polite"
        className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-midnight-950/70 px-4 py-2.5 text-xs"
      >
        {hoveredSeat ? (
          <>
            <div className="flex flex-wrap items-center gap-3">
              <span className="font-mono text-sm font-bold text-white">
                Seat {hoveredSeat.seatNumber}
              </span>
              <span className="rounded-md bg-white/10 px-2 py-0.5 text-slate-200">
                Row {hoveredSeat.rowNumber} • {hoveredSeat.section}
              </span>
              <span className="font-mono font-semibold text-emerald-300">
                {formatINR(hoveredSeat.priceInPaise)}
              </span>
            </div>
            <span className="font-semibold text-purple-200">
              Status: {getSeatStateLabel(hoveredSeat)}
            </span>
          </>
        ) : (
          <span className="text-slate-400">
            Hover or focus any seat to inspect its tier, price, and live status.
          </span>
        )}
      </div>

      {/* Arena Rows by Section */}
      <div className="space-y-6 overflow-x-auto pb-2">
        {visibleSections.map((section) => {
          const sectionSeats = seats.filter((s) => s.section === section.name);
          const sampleSeat = sectionSeats[0];
          const availInSection = sectionSeats.filter((s) => s.status === 'AVAILABLE').length;

          return (
            <div key={section.name} className="min-w-[540px]">
              <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2 px-2">
                <div className="flex items-center gap-2.5">
                  <span
                    className={`inline-flex items-center gap-2 rounded-full border px-3 py-0.5 text-xs font-bold ${section.badgeClass}`}
                  >
                    {section.name}
                  </span>
                  <span className="text-xs text-slate-400">{section.subtitle}</span>
                </div>
                {sampleSeat && (
                  <div className="flex items-center gap-3 text-xs">
                    <span className="text-emerald-300 font-medium">
                      {availInSection} available
                    </span>
                    <span className="font-mono font-semibold text-slate-200">
                      {formatINR(sampleSeat.priceInPaise)} / seat
                    </span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                {section.rows.map((rowLetter) => {
                  const rowSeats = seatsByRow.get(rowLetter) ?? [];
                  return (
                    <div key={rowLetter} className="flex items-center gap-2 sm:gap-3">
                      <span className="w-6 shrink-0 text-center font-mono text-xs font-bold text-slate-400">
                        {rowLetter}
                      </span>

                      <div className="grid flex-1 grid-cols-10 gap-1.5 sm:gap-2">
                        {rowSeats.map((seat, idx) => {
                          const isSelected = selectedSet.has(seat.id);
                          const isAvailable = seat.status === 'AVAILABLE';
                          const isHeldByMe = seat.status === 'HELD' && seat.heldByCurrentUser;
                          const isHeldByOther = seat.status === 'HELD' && !seat.heldByCurrentUser;
                          const isSold = seat.status === 'SOLD';

                          const atLimit = !isSelected && selectedIds.length >= maxSeats;

                          let stateClass = '';
                          if (isSold) {
                            stateClass =
                              'border-rose-500/25 bg-rose-950/45 text-rose-400/50 cursor-not-allowed line-through';
                          } else if (isHeldByMe) {
                            stateClass =
                              'border-amber-400/75 bg-amber-500/20 text-amber-200 cursor-not-allowed';
                          } else if (isHeldByOther) {
                            stateClass =
                              'border-orange-500/35 bg-orange-500/15 text-orange-300/60 cursor-not-allowed';
                          } else if (isSelected) {
                            stateClass =
                              'border-purple-300 bg-purple-600 text-white shadow-md shadow-purple-600/40 ring-2 ring-purple-400/50 scale-[1.03]';
                          } else {
                            stateClass =
                              'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:border-purple-400 hover:bg-purple-500/25 hover:text-white';
                          }

                          const aisleMargin = idx === 4 ? 'mr-2 sm:mr-3' : '';

                          return (
                            <button
                              key={seat.id}
                              type="button"
                              disabled={!isAvailable}
                              aria-pressed={isSelected}
                              aria-label={`Seat ${seat.seatNumber}, ${seat.section} section, ${formatINR(seat.priceInPaise)}, ${getSeatStateLabel(seat)}`}
                              title={`${seat.seatNumber} (${seat.section}) — ${formatINR(seat.priceInPaise)} [${getSeatStateLabel(seat)}]`}
                              onMouseEnter={() => setHoveredSeat(seat)}
                              onFocus={() => setHoveredSeat(seat)}
                              onClick={() => onToggleSeat(seat)}
                              className={`h-9 sm:h-10 rounded-lg border font-mono text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-cyan-400 ${stateClass} ${aisleMargin} ${
                                atLimit && isAvailable ? 'opacity-65' : ''
                              }`}
                            >
                              {seat.seatNumber}
                            </button>
                          );
                        })}
                      </div>

                      <span className="w-6 shrink-0 text-center font-mono text-xs font-bold text-slate-400">
                        {rowLetter}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
