import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { api, ApiError } from '../../lib/api';

/**
 * Landing page for a table QR code: /scan?token=…
 *
 * The token is read once, scrubbed from the address bar immediately, then sent
 * to the server, which validates it and creates a private session cookie. On
 * success the customer lands on the menu with a clean URL.
 */
export default function ScanPage() {
  const navigate = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [working, setWorking] = useState(true);
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;
    started.current = true;

    const params = new URLSearchParams(window.location.search);
    const token = params.get('token');

    // Remove the QR token from the address bar right away.
    if (token) window.history.replaceState({}, '', '/scan');

    if (!token) {
      setWorking(false);
      setError('No table code was found in this link. Please scan the QR code on your table again.');
      return;
    }

    api
      .createGuestSession(token)
      .then(() => navigate('/order', { replace: true }))
      .catch((err) => {
        setWorking(false);
        setError(
          err instanceof ApiError
            ? err.message
            : 'Could not open your table. Please scan the QR code and try again.',
        );
      });
  }, [navigate]);

  return (
    <div className="grid min-h-screen place-items-center bg-neutral-950 px-6 py-12 text-neutral-100">
      <div className="w-full max-w-sm text-center">
        <span className="mx-auto grid h-12 w-12 place-items-center rounded-2xl bg-yellow-500 font-bold text-neutral-950">
          RF
        </span>

        {working ? (
          <div className="mt-6">
            <div className="mx-auto h-5 w-5 animate-spin rounded-full border-2 border-neutral-700 border-t-yellow-400" />
            <p className="mt-3 text-sm text-neutral-400">Opening your table…</p>
          </div>
        ) : (
          <div className="mt-6">
            <p role="alert" className="rounded-xl border border-red-900/60 bg-red-950/40 px-4 py-3 text-sm text-red-300">
              {error}
            </p>
            <Link
              to="/"
              className="mt-4 inline-block text-sm text-yellow-400 underline-offset-4 hover:underline"
            >
              Back to the restaurant page
            </Link>
          </div>
        )}
      </div>
    </div>
  );
}
