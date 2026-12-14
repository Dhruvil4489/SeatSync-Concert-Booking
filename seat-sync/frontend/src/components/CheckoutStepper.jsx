import { Check } from 'lucide-react';

const STEPS = [
  { id: 1, label: 'Select Seats' },
  { id: 2, label: 'Customer Details' },
  { id: 3, label: 'Payment' },
  { id: 4, label: 'Confirmation' },
];

export function CheckoutStepper({ activeStep }) {
  return (
    <nav aria-label="Booking progress" className="no-print">
      <ol className="grid grid-cols-2 gap-2 sm:grid-cols-4 sm:gap-3">
        {STEPS.map((step) => {
          const isCompleted = step.id < activeStep;
          const isCurrent = step.id === activeStep;

          return (
            <li
              key={step.id}
              className={`flex items-center gap-2.5 rounded-xl border px-3 py-2.5 text-xs sm:text-sm transition ${
                isCurrent
                  ? 'border-purple-400/60 bg-purple-600/20 text-white shadow-sm shadow-purple-600/20'
                  : isCompleted
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                    : 'border-white/10 bg-midnight-900/60 text-slate-500'
              }`}
            >
              <span
                className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-xs font-bold ${
                  isCurrent
                    ? 'bg-purple-600 text-white'
                    : isCompleted
                      ? 'bg-emerald-500 text-slate-950'
                      : 'bg-white/10 text-slate-400'
                }`}
              >
                {isCompleted ? <Check className="h-3.5 w-3.5" /> : step.id}
              </span>
              <span className="font-semibold truncate">{step.label}</span>
            </li>
          );
        })}
      </ol>
    </nav>
  );
}
