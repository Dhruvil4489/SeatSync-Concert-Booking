import { useMemo } from 'react';
import { formatINR } from '../services/api';

const SECTION_META = [
  { name: 'VIP', rows: ['A', 'B'], badgeClass: 'text-purple-300 border-purple-500/30 bg-purple-500/10' },
  { name: 'Premium', rows: ['C', 'D', 'E'], badgeClass: 'text-indigo-300 border-indigo-500/30 bg-indigo-500/10' },
  { name: 'Standard', rows: ['F', 'G', 'H'], badgeClass: 'text-slate-300 border-slate-500/30 bg-slate-500/10' },
];

export function SeatMap({ seats, selectedIds, onToggleSeat, maxSeats }) {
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

  return (
    <div className="rounded-2xl border border-white/10 bg-midnight-900/80 p-4 sm:p-6 shadow-xl">
      {/* Stage Banner */}
      <div className="mb-8 flex flex-col items-center">
        <div className="w-full max-w-xl rounded-b-3xl border border-purple-500/40 bg-gradient-to-b from-purple-600/30 via-indigo-600/15 to-transparent py-3 text-center shadow-[0_12px_32px_-8px_rgba(147,51,234,0.35)]">
          <span className="text-xs font-semibold uppercase tracking-[0.28em] text-purple-200">
            Stage — Main Performance Deck
          </span>
        </div>
      </div>

      {/* Arena Rows by Section */}
      <div className="space-y-6 overflow-x-auto pb-2">
        {SECTION_META.map((section) => {
          const sampleSeat = seats.find((s) => s.section === section.name);
          return (
            <div key={section.name} className="min-w-[540px]">
              <div className="mb-2.5 flex items-center justify-between px-2">
                <span
                  className={`inline-flex items-center gap-2 rounded-full border px-3 py-0.5 text-xs font-semibold ${section.badgeClass}`}
                >
                  {section.name} Section
                </span>
                {sampleSeat && (
                  <span className="text-xs font-medium text-slate-400">
                    {formatINR(sampleSeat.priceInPaise)} / seat
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {section.rows.map((rowLetter) => {
                  const rowSeats = seatsByRow.get(rowLetter) ?? [];
                  return (
                    <div key={rowLetter} className="flex items-center gap-2 sm:gap-3">
                      <span className="w-6 shrink-0 text-center font-mono text-xs font-semibold text-slate-400">
                        {rowLetter}
                      </span>

                      <div className="grid flex-1 grid-cols-10 gap-1.5 sm:gap-2">
                        {rowSeats.map((seat, idx) => {
                          const isSelected = selectedSet.has(seat.id);
                          const isAvailable = seat.status === 'AVAILABLE';
                          const isHeldByMe = seat.status === 'HELD' && seat.heldByCurrentUser;
                          const isHeldByOther = seat.status === 'HELD' && !seat.heldByCurrentUser;
                          const isSold = seat.status === 'SOLD';

                          const disabled = !isAvailable || (!isSelected && selectedIds.length >= maxSeats);

                          let stateClass = '';
                          let stateLabel = 'Available';
                          if (isSold) {
                            stateClass =
                              'border-rose-500/25 bg-rose-950/45 text-rose-400/50 cursor-not-allowed line-through';
                            stateLabel = 'Sold';
                          } else if (isHeldByMe) {
                            stateClass =
                              'border-amber-400/70 bg-amber-500/20 text-amber-200 cursor-not-allowed';
                            stateLabel = 'Held by your session';
                          } else if (isHeldByOther) {
                            stateClass =
                              'border-orange-500/35 bg-orange-500/15 text-orange-300/60 cursor-not-allowed';
                            stateLabel = 'Held by another user';
                          } else if (isSelected) {
                            stateClass =
                              'border-purple-300 bg-purple-600 text-white shadow-md shadow-purple-600/35 ring-2 ring-purple-400/50';
                            stateLabel = 'Selected';
                          } else {
                            stateClass =
                              'border-emerald-500/40 bg-emerald-500/10 text-emerald-200 hover:border-purple-400 hover:bg-purple-500/20 hover:text-white';
                          }

                          const aisleMargin = idx === 4 ? 'mr-2 sm:mr-3' : '';

                          return (
                            <button
                              key={seat.id}
                              type="button"
                              disabled={!isAvailable}
                              aria-pressed={isSelected}
                              aria-label={`Seat ${seat.seatNumber}, ${seat.section}, ${formatINR(seat.priceInPaise)}, ${stateLabel}`}
                              title={`${seat.seatNumber} (${seat.section}) — ${formatINR(seat.priceInPaise)} [${stateLabel}]`}
                              onClick={() => onToggleSeat(seat)}
                              className={`h-9 sm:h-10 rounded-lg border font-mono text-xs font-semibold transition focus:outline-none focus-visible:ring-2 focus-visible:ring-purple-400 ${stateClass} ${aisleMargin} ${
                                disabled && isAvailable && !isSelected ? 'opacity-65' : ''
                              }`}
                            >
                              {seat.seatNumber}
                            </button>
                          );
                        })}
                      </div>

                      <span className="w-6 shrink-0 text-center font-mono text-xs font-semibold text-slate-400">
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
