import { useCallback, useEffect, useState } from 'react';
import {
  api,
  getOrCreateSessionId,
  rotateDemoSessionId,
} from './services/api';
import { Navbar } from './components/Navbar';
import { Footer } from './components/Footer';
import { ToastBanner } from './components/ToastBanner';
import { DashboardPage } from './pages/DashboardPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { ConfirmationPage } from './pages/ConfirmationPage';
import { MyBookingsPage } from './pages/MyBookingsPage';
import { SystemStatusPage } from './pages/SystemStatusPage';

const DEFAULT_EVENT_ID = 'neon-nights-2026';

export function App() {
  const [sessionId, setSessionId] = useState(() => getOrCreateSessionId());
  const [view, setView] = useState('dashboard');
  const [activeReservation, setActiveReservation] = useState(null);
  const [lastPaymentResult, setLastPaymentResult] = useState(null);
  const [bookings, setBookings] = useState([]);
  const [bookingsLoading, setBookingsLoading] = useState(false);
  const [bookingsError, setBookingsError] = useState(null);
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'info') => {
    setToast({ id: Date.now(), message, type });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);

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
    showToast(`Switched to new demo session (${newId.slice(0, 12)}…)`, 'info');
  };

  return (
    <div className="min-h-screen flex flex-col text-slate-100">
      <Navbar
        currentView={view}
        onNavigate={(nextView) => {
          setView(nextView);
          if (nextView === 'bookings') loadBookings();
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        bookingsCount={bookings.length}
        sessionId={sessionId}
        onRotateSession={handleRotateSession}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-4 py-8 sm:px-6">
        {view === 'dashboard' && (
          <DashboardPage
            eventId={DEFAULT_EVENT_ID}
            sessionId={sessionId}
            activeReservation={activeReservation}
            onReservationCreated={(res) => {
              setActiveReservation(res);
              setView('checkout');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            onResumeCheckout={() => {
              setView('checkout');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {view === 'checkout' && (
          <CheckoutPage
            reservation={activeReservation}
            sessionId={sessionId}
            onBackToSeats={() => setView('dashboard')}
            onReservationUpdated={(updated) => setActiveReservation(updated)}
            onReservationCancelled={() => {
              setActiveReservation(null);
              setView('dashboard');
              showToast('Seat reservation cancelled and seats released.', 'info');
            }}
            onPaymentSucceeded={(paymentResult) => {
              setActiveReservation(null);
              setLastPaymentResult(paymentResult);
              loadBookings();
              setView('confirmation');
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
        )}

        {view === 'confirmation' && (
          <ConfirmationPage
            paymentResult={lastPaymentResult}
            sessionId={sessionId}
            onViewBookings={() => {
              loadBookings();
              setView('bookings');
            }}
            onBookMore={() => setView('dashboard')}
            onToast={showToast}
          />
        )}

        {view === 'bookings' && (
          <MyBookingsPage
            bookings={bookings}
            loading={bookingsLoading}
            error={bookingsError}
            sessionId={sessionId}
            onRefresh={loadBookings}
            onBookSeats={() => setView('dashboard')}
            onToast={showToast}
          />
        )}

        {view === 'status' && (
          <SystemStatusPage sessionId={sessionId} onToast={showToast} />
        )}
      </main>

      <Footer onNavigate={setView} />
      <ToastBanner toast={toast} onDismiss={() => setToast(null)} />
    </div>
  );
}

export default App;
