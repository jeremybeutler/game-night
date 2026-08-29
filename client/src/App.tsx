import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { Host } from './routes/Host';
import { Phone } from './routes/Phone';

/**
 * Two surfaces, two routes.
 *
 * `/` is the shared screen — a TV or laptop opens it and starts a room.
 * `/play` is the phone. Keeping them on separate paths means a phone that
 * scans the QR lands somewhere unambiguous, and one laptop can drive both
 * during testing.
 */
export default function App() {
  return (
    <BrowserRouter>
      <Routes>
        <Route path="/" element={<Host />} />
        <Route path="/play" element={<Phone />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </BrowserRouter>
  );
}
