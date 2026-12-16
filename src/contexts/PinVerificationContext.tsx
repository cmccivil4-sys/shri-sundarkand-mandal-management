import React, { createContext, useCallback, useContext, useRef, useState } from 'react';
import { LockKeyhole, ShieldCheck, AlertTriangle } from 'lucide-react';
import { Modal } from '../components/common/Modal';
import { getUserPinStatus, setUserPin, verifyUserPin } from '../services/adminSecurityPinService';
import { isValidSixDigitPin, normalizePinInput } from '../utils/pinInput';

interface RequirePinOptions {
  actionLabel: string;
}

interface PinVerificationContextValue {
  requirePin: (options: RequirePinOptions) => Promise<boolean>;
  openManagePinModal: () => void;
}

const PinVerificationContext = createContext<PinVerificationContextValue | null>(null);

type ModalMode = 'loading' | 'verify' | 'setup' | 'manage' | 'error';

export const PinVerificationProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isOpen, setIsOpen] = useState(false);
  const [mode, setMode] = useState<ModalMode>('loading');
  const [actionLabel, setActionLabel] = useState('');
  const [role, setRole] = useState<'admin' | 'member' | null>(null);
  const [pin, setPin] = useState('');
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [statusMessage, setStatusMessage] = useState('');

  const resolverRef = useRef<((verified: boolean) => void) | null>(null);
  const requirePendingRef = useRef(false);

  const resetInputs = () => {
    setPin('');
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setError('');
    setStatusMessage('');
  };

  const closeWithResult = useCallback((result: boolean) => {
    setIsOpen(false);
    setBusy(false);
    const resolve = resolverRef.current;
    resolverRef.current = null;
    requirePendingRef.current = false;
    if (resolve) resolve(result);
  }, []);

  const requirePin = useCallback(async ({ actionLabel: label }: RequirePinOptions): Promise<boolean> => {
    if (resolverRef.current) {
      return false;
    }

    resetInputs();
    requirePendingRef.current = true;
    setActionLabel(label);
    setMode('loading');
    setIsOpen(true);

    return new Promise<boolean>((resolve) => {
      resolverRef.current = resolve;
      getUserPinStatus()
        .then(({ configured, role: userRole }) => {
          setRole(userRole);
          setMode(configured ? 'verify' : 'setup');
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'सुरक्षा PIN स्थिती तपासता आली नाही.');
          setMode('error');
        });
    });
  }, []);

  const openManagePinModal = useCallback(() => {
    if (resolverRef.current) return;
    resetInputs();
    requirePendingRef.current = false;
    setActionLabel('');
    setMode('loading');
    setIsOpen(true);

    getUserPinStatus()
      .then(({ configured, role: userRole }) => {
        setRole(userRole);
        setMode(configured ? 'manage' : 'setup');
      })
      .catch((err) => {
        setError(err instanceof Error ? err.message : 'सुरक्षा PIN स्थिती तपासता आली नाही.');
        setMode('error');
      });
  }, []);

  const handleVerifySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    if (!isValidSixDigitPin(pin)) {
      setError('कृपया आपला नेमका ६ अंकी वैयक्तिक PIN प्रविष्ट करा.');
      return;
    }
    setBusy(true);
    try {
      const ok = await verifyUserPin(pin);
      if (!ok) {
        setError('PIN चुकीचा आहे किंवा ५ चुकीच्या प्रयत्नांनंतर १५ मिनिटांचा लॉक लागू झाला आहे.');
        setPin('');
        return;
      }
      closeWithResult(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PIN पडताळणी करता आली नाही.');
    } finally {
      setBusy(false);
    }
  };

  const handleSetupOrManageSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setStatusMessage('');
    const isManage = mode === 'manage';
    if (isManage && !isValidSixDigitPin(currentPin)) {
      setError('सध्याचा PIN नेमका ६ अंकी टाका.');
      return;
    }
    if (!isValidSixDigitPin(newPin)) {
      setError('नवीन PIN नेमका ६ अंकी असावा.');
      return;
    }
    if (!isValidSixDigitPin(confirmPin)) {
      setError('पुष्टी PIN नेमका ६ अंकी टाका.');
      return;
    }
    if (newPin !== confirmPin) {
      setError('नवीन PIN आणि पुष्टी PIN जुळत नाहीत.');
      return;
    }

    setBusy(true);
    try {
      const ok = await setUserPin(newPin, isManage ? currentPin : undefined);
      if (!ok) {
        setError('सध्याचा PIN चुकीचा आहे किंवा प्रयत्नांची मर्यादा लागू झाली आहे. १५ मिनिटांनी पुन्हा प्रयत्न करा.');
        return;
      }
      if (requirePendingRef.current) {
        closeWithResult(true);
      } else {
        setCurrentPin('');
        setNewPin('');
        setConfirmPin('');
        setMode('manage');
        setStatusMessage(isManage ? 'आपला वैयक्तिक PIN यशस्वीरीत्या बदलला.' : 'आपला वैयक्तिक ६ अंकी PIN यशस्वीरीत्या सेट झाला.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'PIN जतन करता आला नाही.');
    } finally {
      setBusy(false);
    }
  };

  const modalTitle =
    mode === 'verify'
      ? 'वैयक्तिक सुरक्षा PIN पडताळणी'
      : mode === 'setup'
        ? 'वैयक्तिक ६ अंकी PIN सेट करा'
        : mode === 'manage'
          ? 'माझा सुरक्षा PIN बदला'
          : 'सुरक्षा PIN';

  const roleLabel = role === 'admin' ? 'प्रशासक (Admin)' : role === 'member' ? 'सभासद (Member)' : '';

  return (
    <PinVerificationContext.Provider value={{ requirePin, openManagePinModal }}>
      {children}
      <Modal
        isOpen={isOpen}
        onClose={() => closeWithResult(false)}
        title={modalTitle}
      >
        <div className="space-y-4">
          {actionLabel && (
            <div className="rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm text-amber-900">
              <span className="font-medium">नियोजित बदल:</span> {actionLabel}
            </div>
          )}

          {roleLabel && (
            <p className="text-xs text-gray-500">
              खाते भूमिका: <span className="font-medium text-gray-700">{roleLabel}</span> · प्रत्येक सभासदाचा स्वतंत्र ६ अंकी PIN आहे.
            </p>
          )}

          {mode === 'loading' && (
            <p className="text-sm text-gray-600">आपली सुरक्षा PIN स्थिती तपासत आहे…</p>
          )}

          {mode === 'error' && (
            <div className="space-y-3">
              <div role="alert" className="flex items-start gap-2 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{error}</span>
              </div>
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={() => closeWithResult(false)}
                  className="rounded-lg border px-4 py-2 text-sm hover:bg-gray-50"
                >
                  बंद करा
                </button>
              </div>
            </div>
          )}

          {mode === 'verify' && (
            <form noValidate onSubmit={handleVerifySubmit} className="space-y-3">
              <div className="flex items-start gap-2 text-xs text-gray-600">
                <LockKeyhole className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
                <span>कोणताही बदल जतन करण्यापूर्वी आपला स्वतंत्र ६ अंकी सुरक्षा PIN टाकणे आवश्यक आहे.</span>
              </div>
              {error && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm text-red-800">
                  {error}
                </p>
              )}
              <div>
                <label htmlFor="action-pin-verify" className="mb-1 block text-sm font-medium text-gray-700">
                  आपला ६ अंकी PIN *
                </label>
                <input
                  id="action-pin-verify"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  autoFocus
                  value={pin}
                  onChange={(e) => setPin(normalizePinInput(e.target.value))}
                  placeholder="••••••"
                  className="w-full rounded-lg border px-3 py-2 text-sm tracking-widest"
                />
              </div>
              <p className="flex items-center gap-1.5 text-xs text-gray-500">
                <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                <span>५ चुकीच्या प्रयत्नांनंतर १५ मिनिटांचा लॉक लागू होतो.</span>
              </p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => closeWithResult(false)}
                  className="rounded-lg border px-4 py-2 text-sm hover:bg-gray-50"
                >
                  रद्द करा
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-forest px-4 py-2 text-sm font-medium text-white hover:bg-green-800 disabled:opacity-50"
                >
                  {busy ? 'पडताळत आहे…' : 'PIN पडताळा व पुढे जा'}
                </button>
              </div>
            </form>
          )}

          {(mode === 'setup' || mode === 'manage') && (
            <form noValidate onSubmit={handleSetupOrManageSubmit} className="space-y-3">
              <p className="text-xs text-gray-600">
                {mode === 'setup'
                  ? 'आपल्या खात्यासाठी अद्याप ६ अंकी सुरक्षा PIN सेट केलेला नाही. पुढे जाण्यासाठी आपला स्वतंत्र PIN तयार करा.'
                  : 'येथून आपण आपला स्वतःचा ६ अंकी सुरक्षा PIN बदलू शकता.'}
              </p>
              {statusMessage && (
                <p role="status" className="rounded-lg border border-green-200 bg-green-50 p-2.5 text-sm text-green-800">
                  {statusMessage}
                </p>
              )}
              {error && (
                <p role="alert" className="rounded-lg border border-red-200 bg-red-50 p-2.5 text-sm text-red-800">
                  {error}
                </p>
              )}
              {mode === 'manage' && (
                <div>
                  <label htmlFor="manage-current-pin" className="mb-1 block text-sm font-medium text-gray-700">
                    सध्याचा ६ अंकी PIN *
                  </label>
                  <input
                    id="manage-current-pin"
                    type="password"
                    inputMode="numeric"
                    autoComplete="off"
                    value={currentPin}
                    onChange={(e) => setCurrentPin(normalizePinInput(e.target.value))}
                    className="w-full rounded-lg border px-3 py-2 text-sm tracking-widest"
                  />
                </div>
              )}
              <div>
                <label htmlFor="manage-new-pin" className="mb-1 block text-sm font-medium text-gray-700">
                  नवीन ६ अंकी PIN *
                </label>
                <input
                  id="manage-new-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  autoFocus={mode === 'setup'}
                  value={newPin}
                  onChange={(e) => setNewPin(normalizePinInput(e.target.value))}
                  className="w-full rounded-lg border px-3 py-2 text-sm tracking-widest"
                />
              </div>
              <div>
                <label htmlFor="manage-confirm-pin" className="mb-1 block text-sm font-medium text-gray-700">
                  नवीन PIN पुन्हा टाका *
                </label>
                <input
                  id="manage-confirm-pin"
                  type="password"
                  inputMode="numeric"
                  autoComplete="new-password"
                  value={confirmPin}
                  onChange={(e) => setConfirmPin(normalizePinInput(e.target.value))}
                  className="w-full rounded-lg border px-3 py-2 text-sm tracking-widest"
                />
              </div>
              <p className="text-xs text-gray-500">मराठी (०–९) किंवा इंग्रजी (0–9) अंक वापरू शकता.</p>
              <div className="flex justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => closeWithResult(false)}
                  className="rounded-lg border px-4 py-2 text-sm hover:bg-gray-50"
                >
                  {statusMessage ? 'बंद करा' : 'रद्द करा'}
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-amber-700 px-4 py-2 text-sm font-medium text-white hover:bg-amber-800 disabled:opacity-50"
                >
                  {busy
                    ? 'जतन होत आहे…'
                    : mode === 'manage'
                      ? 'PIN बदला'
                      : requirePendingRef.current
                        ? 'PIN सेट करा व जतन करा'
                        : 'PIN सेट करा'}
                </button>
              </div>
            </form>
          )}
        </div>
      </Modal>
    </PinVerificationContext.Provider>
  );
};

export function usePinVerification(): PinVerificationContextValue {
  const ctx = useContext(PinVerificationContext);
  if (!ctx) {
    throw new Error('usePinVerification must be used inside PinVerificationProvider.');
  }
  return ctx;
}
