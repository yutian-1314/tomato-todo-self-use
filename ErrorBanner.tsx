import { useEffect, useState } from 'react';
import { subscribeErrors } from './errors';
import { CloseIcon } from './icons';
import './ErrorBanner.css';

const AUTO_HIDE_MS = 6000;

export default function ErrorBanner() {
  const [message, setMessage] = useState<string | null>(null);

  useEffect(() => {
    let timer: number | undefined;

    const unsubscribe = subscribeErrors((next) => {
      setMessage(next);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setMessage(null), AUTO_HIDE_MS);
    });

    return () => {
      unsubscribe();
      window.clearTimeout(timer);
    };
  }, []);

  if (!message) return null;

  return (
    <div className="banner" role="alert">
      <span>{message}</span>
      <button
        type="button"
        className="banner__close"
        onClick={() => setMessage(null)}
        aria-label="关闭提示"
      >
        <CloseIcon />
      </button>
    </div>
  );
}
