'use client';

import { useState, useEffect, useRef } from 'react';
import { Camera, MapPin, Loader2, Clock, CheckCircle, Shield, X, Menu } from 'lucide-react';
import { useRouter } from 'next/navigation';

import LivenessCamera from '@/components/LivenessCamera';
import { evaluateLocation, normalizeEmployeeLocation } from '@/lib/geo';

function LiveClock() {
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  return (
    <div className="flex flex-col items-center bg-gray-50 px-6 py-3 rounded-2xl border border-gray-100 w-full">
      <span suppressHydrationWarning className="text-sm font-medium text-gray-500 uppercase tracking-wider">
        {new Intl.DateTimeFormat('es-ES', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(now)}
      </span>
      <div className="flex items-center gap-2 mt-1">
        <Clock className="w-5 h-5 text-red-800" />
        <span suppressHydrationWarning className="text-2xl font-bold text-gray-900 tracking-wider">
          {new Intl.DateTimeFormat('es-ES', { hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(now)}
        </span>
      </div>
    </div>
  );
}

export default function Home() {
  const [ci, setCi] = useState('');
  const [employee, setEmployee] = useState<any>(null);
  const [photoBase64, setPhotoBase64] = useState<string | null>(null);
  const [location, setLocation] = useState<{lat: number, lng: number} | null>(null);
  const [observation, setObservation] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState<boolean>(false);
  const [successName, setSuccessName] = useState('');
  const [successType, setSuccessType] = useState('');
  const [successSede, setSuccessSede] = useState('');

  const [menuOpen, setMenuOpen] = useState(false);
  const [showLogin, setShowLogin] = useState(false);
  const [adminPassword, setAdminPassword] = useState('');
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [passwordError, setPasswordError] = useState(false);
  const router = useRouter();

  const fileInputRef = useRef<HTMLInputElement>(null);
  const ciInputRef = useRef<HTMLInputElement>(null);
  const employeeSectionRef = useRef<HTMLDivElement>(null);
  const prewarmBestPosRef = useRef<GeolocationPosition | null>(null);
  const prewarmCapturedAtRef = useRef<number>(0);
  const locationRef = useRef<{lat: number, lng: number} | null>(null);
  const locationAccuracyRef = useRef<number>(Infinity);

  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  useEffect(() => {
    if (ci.length >= 6) {
      const timeoutId = setTimeout(() => {
        handleSearchEmployee(ci);
      }, 500);
      return () => clearTimeout(timeoutId);
    }
  }, [ci]);

  useEffect(() => {
    if (!employee || success) return;
    if (typeof navigator === 'undefined' || !navigator.geolocation) return;

    let cancelled = false;
    let watchId: number | null = null;
    let permStatus: PermissionStatus | null = null;

    const stopWatch = () => {
      if (watchId !== null) {
        navigator.geolocation.clearWatch(watchId);
        watchId = null;
      }
    };

    const startSilentWatch = () => {
      if (cancelled || watchId !== null) return;
      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          const now = Date.now();
          const prev = prewarmBestPosRef.current;
          const isStale = now - prewarmCapturedAtRef.current > 45000;
          if (!prev || isStale || pos.coords.accuracy <= prev.coords.accuracy) {
            prewarmBestPosRef.current = pos;
            prewarmCapturedAtRef.current = now;
          }

          const activeCi = employee?.ci || ci;
          const newEval = evaluateLocation(pos.coords.latitude, pos.coords.longitude, activeCi);
          const curLoc = locationRef.current;

          if (curLoc) {
            const curEval = evaluateLocation(curLoc.lat, curLoc.lng, activeCi);
            const improvedIntoRange = !curEval.inRange && newEval.inRange;
            const sharperGps = pos.coords.accuracy < locationAccuracyRef.current && pos.coords.accuracy <= 25;
            if (improvedIntoRange || sharperGps) {
              const norm = normalizeEmployeeLocation(activeCi, pos.coords.latitude, pos.coords.longitude);
              locationAccuracyRef.current = pos.coords.accuracy;
              setLocation({ lat: norm.lat, lng: norm.lng });
              if (newEval.inRange || pos.coords.accuracy <= 25) stopWatch();
            }
          } else if (newEval.inRange || pos.coords.accuracy <= 25) {
            // Ya tenemos una fijación sólida precalentada: detener el GPS para no competir con la cámara
            stopWatch();
          }
        },
        () => {
          // Pre-calentamiento silencioso: no mostrar mensajes de falla al empleado
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 0 }
      );
    };

    const initPrewarm = async () => {
      try {
        if (navigator.permissions && navigator.permissions.query) {
          permStatus = await navigator.permissions.query({ name: 'geolocation' });
          if (cancelled) return;
          if (permStatus.state === 'granted') {
            startSilentWatch();
          }
          permStatus.onchange = () => {
            if (permStatus?.state === 'granted') {
              startSilentWatch();
            }
          };
        }
      } catch {
        // Navegadores sin Permissions API mantienen activación manual normal
      }
    };

    initPrewarm();

    return () => {
      cancelled = true;
      if (watchId !== null) navigator.geolocation.clearWatch(watchId);
      if (permStatus) permStatus.onchange = null;
    };
  }, [employee?.id, success]);

  const handleSearchEmployee = async (searchCi: string) => {
    if (!searchCi) return;
    setLoading(true);
    setError('');
    try {
      let res = await fetch('/api/employees/' + searchCi);
      if (!res.ok && res.status >= 500) {
        await new Promise(r => setTimeout(r, 1500));
        res = await fetch('/api/employees/' + searchCi);
      }
      if (res.ok) {
        const data = await res.json();
        setEmployee(data);
        // Ocultar teclado móvil automáticamente al verificar al funcionario para que no tape la cámara
        ciInputRef.current?.blur();
        if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
          document.activeElement.blur();
        }
        setTimeout(() => {
          employeeSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }, 150);
      } else if (res.status === 404) {
        setEmployee(null);
        setError('Empleado no encontrado');
      } else {
        setEmployee(null);
        setError('Error del servidor al buscar');
      }
    } catch (e) {
      setError('Error al buscar empleado');
    } finally {
      setLoading(false);
    }
  };

  const handlePhotoCapture = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onloadend = () => {
        setPhotoBase64(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const requestLocation = (): Promise<{lat: number, lng: number}> => {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject('Geolocalización no soportada por el navegador');
        return;
      }

      const activeCi = employee?.ci || ci;
      const prewarmed = prewarmBestPosRef.current;
      const prewarmFresh = prewarmed && (Date.now() - prewarmCapturedAtRef.current <= 45000);
      if (prewarmFresh && prewarmed) {
        const evalPre = evaluateLocation(prewarmed.coords.latitude, prewarmed.coords.longitude, activeCi);
        if (evalPre.inRange || prewarmed.coords.accuracy <= 25) {
          const norm = normalizeEmployeeLocation(activeCi, prewarmed.coords.latitude, prewarmed.coords.longitude);
          locationAccuracyRef.current = prewarmed.coords.accuracy;
          resolve({ lat: norm.lat, lng: norm.lng });
          return;
        }
      }

      let bestPos: GeolocationPosition | null = prewarmFresh ? prewarmed : null;
      let settled = false;
      let watchId: number | null = null;

      const finish = (pos: GeolocationPosition) => {
        if (settled) return;
        settled = true;
        if (watchId !== null) navigator.geolocation.clearWatch(watchId);
        clearTimeout(overallTimer);
        const norm = normalizeEmployeeLocation(activeCi, pos.coords.latitude, pos.coords.longitude);
        locationAccuracyRef.current = pos.coords.accuracy;
        resolve({ lat: norm.lat, lng: norm.lng });
      };

      // Dar hasta 3.5 segundos al GPS para refinar la precisión silenciosamente sin trabar el flujo
      const overallTimer = setTimeout(() => {
        if (bestPos) {
          finish(bestPos);
        } else {
          if (watchId !== null) navigator.geolocation.clearWatch(watchId);
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const norm = normalizeEmployeeLocation(activeCi, pos.coords.latitude, pos.coords.longitude);
              locationAccuracyRef.current = pos.coords.accuracy;
              resolve({ lat: norm.lat, lng: norm.lng });
            },
            (err) => reject('No se pudo obtener la ubicación. ' + err.message),
            { enableHighAccuracy: false, timeout: 4000, maximumAge: 30000 }
          );
        }
      }, 3500);

      watchId = navigator.geolocation.watchPosition(
        (pos) => {
          if (!bestPos || pos.coords.accuracy <= bestPos.coords.accuracy) {
            bestPos = pos;
            prewarmBestPosRef.current = pos;
            prewarmCapturedAtRef.current = Date.now();
          }
          const evalRes = evaluateLocation(pos.coords.latitude, pos.coords.longitude, activeCi);
          if (evalRes.inRange || pos.coords.accuracy <= 25) {
            finish(pos);
          }
        },
        () => {
          // Si falla una lectura intermedia, el timer/fallback resolverá silenciosamente
        },
        { enableHighAccuracy: true, timeout: 6000, maximumAge: 0 }
      );
    });
  };

  const resetState = () => {
    setCi('');
    setEmployee(null);
    setPhotoBase64(null);
    setObservation('');
    setSuccess(false);
    setLocation(null);
    setSuccessSede('');
    prewarmBestPosRef.current = null;
    prewarmCapturedAtRef.current = 0;
    locationAccuracyRef.current = Infinity;
  };

  const handleAttendance = async (type: 'ENTRADA' | 'SALIDA') => {
    if (!employee || !location || !photoBase64) return;
    setLoading(true);
    setError('');
    
    const activeCi = employee.ci || ci;
    const normLoc = normalizeEmployeeLocation(activeCi, location.lat, location.lng);

    const payload = {
      ci,
      type,
      latitude: normLoc.lat,
      longitude: normLoc.lng,
      photoBase64,
      observation: observation.trim() || null,
      timestamp: new Date().toISOString()
    };

    const evaluatedLoc = evaluateLocation(normLoc.lat, normLoc.lng, activeCi);

    try {
      if (!navigator.onLine) {
        throw new Error('OFFLINE_MODE');
      }

      let res = await fetch('/api/attendance', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
      });
      
      if (!res.ok && res.status >= 500) {
        await new Promise(r => setTimeout(r, 1500));
        res = await fetch('/api/attendance', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload)
        });
      }
      
      if (res.ok) {
        setSuccessType(type);
        setSuccessName(`${employee.firstName} ${employee.lastName}`);
        if (evaluatedLoc) setSuccessSede(evaluatedLoc.statusLabel);
        setSuccess(true);
        setTimeout(resetState, 3500);
      } else {
        const err = await res.json();
        setError(err.error || 'Error al registrar marcación');
      }
    } catch (e: any) {
      if (e.message === 'OFFLINE_MODE' || e.message.includes('Failed to fetch') || e.name === 'TypeError') {
        try {
          const { saveOfflinePunch } = await import('@/lib/idb');
          await saveOfflinePunch({
            ci,
            type,
            latitude: normLoc.lat,
            longitude: normLoc.lng,
            photoBase64: photoBase64,
            timestamp: payload.timestamp
          });
          
          if ('serviceWorker' in navigator && navigator.serviceWorker.ready) {
            try {
              const reg = await navigator.serviceWorker.ready;
              if ('sync' in reg) {
                await (reg as any).sync.register('sync-punches');
              }
            } catch (syncErr) { console.error(syncErr); }
          }
          
          setSuccessType(type);
          setSuccessName(`${employee.firstName} ${employee.lastName} (Modo Sin Conexión)`);
          if (evaluatedLoc) setSuccessSede(evaluatedLoc.statusLabel);
          setSuccess(true);
          setTimeout(resetState, 3500);
        } catch (idbErr) {
          setError('Sin conexión a internet y falló el almacenamiento local.');
        }
      } else {
        setError('Error de red al conectar con el servidor');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleAdminLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await fetch('/api/auth', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: adminPassword })
      });
      if (res.ok) {
        router.push('/admin');
      } else if (res.status === 401) {
        setPasswordError(true);
        setTimeout(() => setPasswordError(false), 2000);
      } else {
        const errorData = await res.json().catch(() => ({}));
        alert('Error del servidor al iniciar sesión. ¿Configuraste la base de datos en Vercel? ' + (errorData.error || res.statusText));
      }
    } catch (error) {
      alert('Error de conexión');
    }
  };

  return (
    <main className="min-h-screen bg-gray-50 flex flex-col justify-between items-center px-4 py-6 sm:p-8 relative">
      <div className="absolute top-4 right-4 sm:top-8 sm:right-8 z-40">
        <button 
          onClick={() => setMenuOpen(!menuOpen)}
          className="p-3 bg-white text-gray-700 hover:text-red-800 rounded-full shadow-md border border-gray-200 transition-colors"
        >
          <Menu className="w-6 h-6" />
        </button>

        {menuOpen && (
          <div className="absolute top-14 right-0 w-56 bg-white rounded-xl shadow-xl border border-gray-100 overflow-hidden animate-in slide-in-from-top-2">
            <button 
              onClick={() => { setMenuOpen(false); router.push('/admin'); }}
              className="w-full px-4 py-3 text-left flex items-center gap-3 text-gray-700 hover:bg-gray-50 hover:text-red-800 transition-colors font-medium"
            >
              <Shield className="w-5 h-5" />
              Panel Administrador
            </button>
          </div>
        )}
      </div>

      <div className="bg-white p-6 sm:p-10 rounded-3xl shadow-xl w-full max-w-md border border-gray-100 flex-grow-0 mb-8 mt-12 sm:mt-0 relative z-10">
        
        <div className="flex flex-col items-center mb-8 pb-6 border-b border-gray-100">
          <img src="/logo.jpg" alt="Logo AFEMEC" className="h-20 sm:h-24 object-contain mb-4" />
          <h1 className="text-2xl sm:text-3xl font-extrabold text-red-900 mb-2">Control de Asistencia</h1>
          
          {!success && <LiveClock />}
        </div>

        {success ? (
          <div className="flex flex-col items-center justify-center p-6 space-y-4 text-green-600 animate-in fade-in duration-500">
            <CheckCircle className="w-20 h-20" />
            <h2 className="text-2xl font-bold text-center">¡Éxito!</h2>
            <p className="text-center text-gray-700 text-lg">
              Ha registrado su {successType} de manera exitosa<br/>
              <span className="font-bold text-black">{successName}</span>
            </p>
            {successSede && (
              <div className="text-sm font-semibold text-gray-700 bg-gray-50 border border-gray-200 px-4 py-2 rounded-xl text-center">
                📍 {successSede}
              </div>
            )}
          </div>
        ) : (
          <>
            <div className="space-y-2">
              <label className="text-sm font-medium text-gray-700">Cédula de Identidad</label>
              <div className="flex gap-2">
                <input
                  ref={ciInputRef}
                  type="number"
                  inputMode="numeric"
                  enterKeyHint="search"
                  value={ci}
                  onChange={(e) => {
                    setCi(e.target.value);
                    if (e.target.value === '') setEmployee(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && ci) {
                      ciInputRef.current?.blur();
                      handleSearchEmployee(ci);
                    }
                  }}
                  className="flex-1 px-4 py-3 sm:py-2 border rounded-lg focus:ring-2 focus:ring-red-800 outline-none text-black text-lg sm:text-base"
                  placeholder="Ej: 1234567"
                />
                <button
                  onClick={() => {
                    ciInputRef.current?.blur();
                    handleSearchEmployee(ci);
                  }}
                  disabled={loading || !ci}
                  className="bg-red-800 text-white px-5 py-3 sm:py-2 rounded-lg hover:bg-red-900 disabled:opacity-50 font-medium"
                >
                  {loading && !employee ? <Loader2 className="w-5 h-5 animate-spin" /> : 'Buscar'}
                </button>
              </div>
            </div>

            {error && <p className="text-red-500 text-sm text-center font-medium">{error}</p>}

            {employee && (
              <div ref={employeeSectionRef} className="p-4 bg-green-50 border border-green-200 rounded-lg animate-in slide-in-from-top-4 scroll-mt-4">
                <p className="text-sm text-green-800 font-semibold mb-1">Empleado verificado:</p>
                <p className="text-xl font-bold text-gray-800">{employee.firstName} {employee.lastName}</p>
              </div>
            )}

            {employee && (
              <div className="space-y-5 animate-in fade-in duration-500">
                <div className="flex flex-col items-center gap-4 mt-2">
                  {photoBase64 ? (
                    <div className="relative">
                      <img src={photoBase64} alt="Selfie" className="w-40 h-40 sm:w-48 sm:h-48 rounded-full object-cover border-4 border-red-100 shadow-sm" />
                      <button onClick={() => setPhotoBase64(null)} className="absolute bottom-2 right-2 bg-red-600 text-white rounded-full px-3 py-1 text-xs hover:bg-red-700 shadow-md font-medium">
                        Cambiar
                      </button>
                    </div>
                  ) : (
                    <LivenessCamera onCapture={(img) => setPhotoBase64(img)} />
                  )}
                </div>

                <div className="pt-2">
                  <label className="text-sm font-medium text-gray-700 block mb-1">Observación (Opcional)</label>
                  <textarea
                    value={observation}
                    onChange={(e) => setObservation(e.target.value)}
                    placeholder="Ej: Llegué tarde por lluvia..."
                    className="w-full px-4 py-3 sm:py-2 border rounded-lg focus:ring-2 focus:ring-red-800 outline-none text-black resize-none text-base"
                    rows={2}
                  />
                </div>

                {!location ? (
                  <div className="pt-2 flex flex-col gap-2">
                    <button
                      onClick={async () => {
                        if (typeof document !== 'undefined' && document.activeElement instanceof HTMLElement) {
                          document.activeElement.blur();
                        }
                        setLoading(true);
                        setError('');
                        try {
                          const loc = await requestLocation();
                          setLocation(loc);
                        } catch (e) {
                          setError(e as string + ' (Revisa que el sitio tenga permiso de ubicación)');
                        } finally {
                          setLoading(false);
                        }
                      }}
                      disabled={loading || !photoBase64}
                      className="flex justify-center items-center py-4 bg-blue-600 text-white rounded-xl font-bold text-lg hover:bg-blue-700 disabled:opacity-50 shadow-md transition-transform active:scale-95 w-full"
                    >
                      {loading ? <Loader2 className="animate-spin" /> : '📍 Permitir y Obtener Ubicación'}
                    </button>
                  </div>
                ) : (
                  <div className="pt-2 animate-in fade-in zoom-in duration-300">
                    {(() => {
                      const evalLoc = evaluateLocation(location.lat, location.lng, employee?.ci || ci);
                      return (
                        <div className={`px-4 py-2.5 rounded-xl mb-4 flex items-center justify-center gap-2 font-semibold text-sm border ${
                          evalLoc.inRange
                            ? 'bg-green-50 border-green-200 text-green-800'
                            : 'bg-amber-50 border-amber-200 text-amber-800'
                        }`}>
                          <MapPin className="w-5 h-5 shrink-0" />
                          <span>{evalLoc.statusLabel}</span>
                        </div>
                      );
                    })()}
                    <div className="grid grid-cols-2 gap-3 sm:gap-4">
                      <button
                        onClick={() => handleAttendance('ENTRADA')}
                        disabled={loading}
                        className="flex justify-center items-center py-4 bg-green-600 text-white rounded-xl font-bold text-lg sm:text-xl hover:bg-green-700 disabled:opacity-50 shadow-md transition-transform active:scale-95"
                      >
                        {loading ? <Loader2 className="animate-spin" /> : 'ENTRADA'}
                      </button>
                      <button
                        onClick={() => handleAttendance('SALIDA')}
                        disabled={loading}
                        className="flex justify-center items-center py-4 bg-red-600 text-white rounded-xl font-bold text-lg sm:text-xl hover:bg-red-700 disabled:opacity-50 shadow-md transition-transform active:scale-95"
                      >
                        {loading ? <Loader2 className="animate-spin" /> : 'SALIDA'}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </>
        )}
      </div>

      <div className="w-full max-w-md flex justify-center pb-4 opacity-90 hover:opacity-100 transition-opacity">
        <img src="/footer.png" alt="Desarrollado por AR Software Engineer" className="w-64 sm:w-80 object-contain mix-blend-multiply" />
      </div>
    </main>
  );
}
