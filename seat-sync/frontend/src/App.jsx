import { useCallback, useEffect, useState } from 'react';
import {
  api,
  getOrCreateSessionId,
  rotateDemoSessionId,
} from './services/api';
import { Navbar } from './components/Navbar';
import { DemoStatusPanel } from './components/DemoStatusPanel';
import { DashboardPage } from './pages/DashboardPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { ConfirmationPage } from './pages/ConfirmationPage';
import { MyBookingsPage } from './pages/MyBookingsPage';

const DEFAULT_EVENT_ID = 'neon-nights-2026';

export function App() {
  const [sessionId, setSessionId] = useState(() => getOrCreateSessionId());
  const [view, setView] = useState('dashboard');
  const [activeReservation, setActiveReservation] = useState(null);
  const [lastPaymentResult, setLastPaymentResult] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState(null);
  const [showSystemPanel, setShowSystemPanel] = useState(false);

  const loadBookings = useCallback(async () => {
    setBookingsLoading(true);
    try {
      const list = await api.getBookings(sessionId);
      setBookings(list);
      setBookingsError(null);
    } catch (err) {
      setBookingsError(err.message || 'Unable to load bookings.');
    } finally {
      setBookingsLoading(false);
    }
  }, [sessionId]);

  useEffect(() => {
    loadBookings();
  }, [loadBookings]);

  const handleRotateSession = () => {
    const newId = rotateDemoSessionId();
    setSessionId(newId);
    setActiveReservation(null);
    setLastPaymentResult(null);
    setView('dashboard');
  };

  return (
    <div className="min-h-screen flex flex-col text-slate-100">
      <Navbar
        currentView={view}
        onNavigate={(nextView) => {
          setView(nextView);
          if (nextView === 'bookings') loadBookings();
        }}
        bookingsCount={bookings.length}
        sessionId={sessionId}
        onRotateSession={handleRotateSession}
        showSystemPanel={showSystemPanel}
        onToggleSystemPanel={() => setShowSystemPanel((prev) => !prev)}
      />

      {showSystemPanel && (
        <DemoStatusPanel sessionId={sessionId} onClose={() => setShowSystemPanel(false)} />
      )}

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {view === 'dashboard' && (
          <DashboardPage
            eventId={DEFAULT_EVENT_ID}
            sessionId={sessionId}
            activeReservation={activeReservation}
            onReservationCreated={(res) => {
              setActiveReservation(res);
              setView('checkout');
            }}
            onResumeCheckout={() => setView('checkout')}
          />
        )}

        {view === 'checkout' && (
          <CheckoutPage
            reservation={activeReservation}
            sessionId={sessionId}
            onBackToSeats={() => setView('dashboard')}
            onReservationCancelled={() => {
              setActiveReservation(null);
              setView('dashboard');
            }}
            onPaymentSucceeded={(paymentResult) => {
              setActiveReservation(null);
              setLastPaymentResult(paymentResult);
              loadBookings();
              setView('confirmation');
            }}
          />
        )}

        {view === 'confirmation' && (
          <ConfirmationPage
            paymentResult={lastPaymentResult}
            onViewBookings={() => {
              loadBookings();
              setView('bookings');
            }}
            onBookMore={() => setView('dashboard')}
          />
        )}

        {view === 'bookings' && (
          <MyBookingsPage
            bookings={bookings}
            loading={bookingsLoading}
            error={bookingsError}
            onRefresh={loadBookings}
            onBookSeats={() => setView('dashboard')}
          />
        )}
      </main>

      <footer className="no-print border-t border-white/10 bg-midnight-950/80 py-5 text-center text-xs text-slate-500">
        SeatSync • Real-Time Concert Ticket Booking Platform • Local SQLite Transactional MVP (Demo Mode)
      </footer>
    </div>
  );
}

export default App;
