import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import { LinkButton } from '@/src/common/components/primitives/LinkButton';
import { Text } from '@/src/common/components/primitives/Text';
import { useTheme } from '@/src/common/theme/provider';
import { Atoms } from '@/src/common/theme/tokens';
import {
  PAIRING_SCAN_COPY,
  type PairIdentityCameraComponent,
} from './PairIdentityCamera.types';
import { PairIdentityManualEntry } from './PairIdentityManualEntry';

// Cached promise used by `supportsQrScanning()` so that we only need to check once
// per session.
let qrScanningSupport: Promise<boolean> | null = null;

function supportsQrScanning(): Promise<boolean> {
  qrScanningSupport ??= (async () => {
    if (
      typeof window === 'undefined' ||
      !navigator.mediaDevices?.getUserMedia ||
      !('BarcodeDetector' in window)
    ) {
      return false;
    }

    try {
      const formats: string[] =
        // @ts-expect-error BarcodeDetector is not in lib.dom
        await window.BarcodeDetector.getSupportedFormats();
      return formats.includes('qr_code');
    } catch {
      return false;
    }
  })();

  return qrScanningSupport;
}

export const PairIdentityCamera: PairIdentityCameraComponent = ({
  onCodeScanned,
  copy = PAIRING_SCAN_COPY,
}) => {
  const [input, setInput] = useState('');
  const [useCamera, setUseCamera] = useState(true);
  const [qrSupported, setQrSupported] = useState<boolean | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const scannedRef = useRef(false);
  const { theme } = useTheme();

  const canProbeCamera = qrSupported === true;
  const canUseCamera = useCamera && canProbeCamera;

  useEffect(() => {
    let cancelled = false;
    void supportsQrScanning().then((supported) => {
      if (!cancelled) {
        setQrSupported(supported);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!canUseCamera || !videoRef.current) {
      return;
    }

    let stream: MediaStream | null = null;
    let cancelled = false;
    let rafId: number | null = null;
    void navigator.mediaDevices
      .getUserMedia({ video: { facingMode: 'environment' } })
      .then(async (nextStream) => {
        if (cancelled || !videoRef.current) {
          nextStream.getTracks().forEach((track) => {
            track.stop();
          });
          return;
        }

        stream = nextStream;
        videoRef.current.srcObject = nextStream;
        await videoRef.current.play();

        // @ts-expect-error BarcodeDetector is not in lib.dom
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });

        const detectFrame = async () => {
          if (cancelled || scannedRef.current || !videoRef.current) {
            return;
          }

          try {
            const barcodes = await detector.detect(videoRef.current);
            const raw = barcodes[0]?.rawValue;
            if (raw) {
              scannedRef.current = true;
              onCodeScanned(raw);
              return;
            }
          } catch {}

          rafId = window.requestAnimationFrame(() => {
            void detectFrame();
          });
        };

        rafId = window.requestAnimationFrame(() => {
          void detectFrame();
        });
      })
      .catch(() => {
        if (!cancelled) {
          setUseCamera(false);
        }
      });

    return () => {
      cancelled = true;
      if (rafId !== null) {
        window.cancelAnimationFrame(rafId);
      }
      stream?.getTracks().forEach((track) => {
        track.stop();
      });
    };
  }, [canUseCamera, onCodeScanned]);

  const handleContinue = () => {
    if (!input.trim()) return;
    onCodeScanned(input);
  };

  if (qrSupported === null) {
    return null;
  }

  return (
    <>
      {canUseCamera ? (
        <>
          <Text variant="body" color="muted">
            {copy.hint}
          </Text>
          <View
            style={[
              Atoms.rounded_md,
              {
                overflow: 'hidden',
                backgroundColor: theme.colors.dark,
              },
            ]}
          >
            <video
              ref={videoRef}
              muted
              autoPlay
              playsInline
              style={{
                width: '100%',
                height: 'auto',
              }}
            />
          </View>

          <LinkButton
            title="Can't scan? Paste link manually"
            onPress={() => setUseCamera(false)}
            variant="small"
            underlineOnHover
          />
        </>
      ) : (
        <>
          <PairIdentityManualEntry
            input={input}
            setInput={setInput}
            onContinue={handleContinue}
            copy={copy}
          />

          {canProbeCamera ? (
            <LinkButton
              title="Use camera instead"
              onPress={() => {
                scannedRef.current = false;
                setUseCamera(true);
              }}
              variant="small"
              underlineOnHover
            />
          ) : null}
        </>
      )}
    </>
  );
};
