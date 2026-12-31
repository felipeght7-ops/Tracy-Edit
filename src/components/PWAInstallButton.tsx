import { useEffect, useState } from 'react';
import { Smartphone, X } from 'lucide-react';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export function PWAInstallButton() {
  const [deferredPrompt, setDeferredPrompt] = useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [isIOS, setIsIOS] = useState(false);
  const [showIOSGuide, setShowIOSGuide] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    const ua = window.navigator.userAgent.toLowerCase();
    setIsIOS(/iphone|ipad|ipod/.test(ua));

    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => {
      setIsInstalled(true);
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  if (isInstalled || (!deferredPrompt && !isIOS)) return null;

  const handleInstall = async () => {
    if (deferredPrompt) {
      await deferredPrompt.prompt();
      const { outcome } = await deferredPrompt.userChoice;
      if (outcome === 'accepted') {
        setIsInstalled(true);
        setDeferredPrompt(null);
      }
      return;
    }
    if (isIOS) setShowIOSGuide(true);
  };

  return (
    <>
      <button
        onClick={() => void handleInstall()}
        title="Instalar Tracy Edit na tela inicial"
        className="flex items-center gap-1 px-2 py-1 rounded-md bg-[#EC4899]/15 hover:bg-[#EC4899]/25 border border-[#EC4899]/50 text-[#F472B6] text-[11px] font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Smartphone className="w-3.5 h-3.5" />
        <span className="hidden sm:inline">Instalar</span>
      </button>

      {showIOSGuide && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xs rounded-2xl bg-[#15181F] border border-[#EC4899]/45 p-5 shadow-2xl text-center space-y-3">
            <div className="flex justify-end -mt-1 -mr-1">
              <button
                onClick={() => setShowIOSGuide(false)}
                className="p-1 rounded-full text-[#94A3B8] hover:text-white hover:bg-[#232836] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <img
              src="/apple-touch-icon.png"
              alt="Tracy Edit"
              className="w-16 h-16 rounded-2xl mx-auto border border-[#F5B942]/60 shadow-lg -mt-4"
            />
            <h3 className="text-[15px] font-bold text-white">
              Colocar no iPhone
            </h3>
            <p className="text-[12.5px] text-[#CBD5E1] leading-relaxed">
              1. Toque em <strong className="text-white">Compartilhar</strong> no Safari.<br />
              2. Escolha <strong className="text-[#F472B6]">Adicionar à Tela de Início</strong>.
            </p>
            <button
              onClick={() => setShowIOSGuide(false)}
              className="w-full py-2 rounded-lg bg-[#DB2777] hover:bg-[#EC4899] text-white text-[12.5px] font-semibold cursor-pointer"
            >
              Entendi
            </button>
          </div>
        </div>
      )}
    </>
  );
}
