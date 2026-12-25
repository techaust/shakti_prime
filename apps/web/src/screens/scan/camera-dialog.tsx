'use client';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@shakti/ui';
import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';
import type { CameraDialogProps } from './scan-field';

interface DetectedBarcode {
  rawValue: string;
}
interface BarcodeReader {
  detect(source: CanvasImageSource): Promise<DetectedBarcode[]>;
}
type BarcodeReaderClass = new (options?: { formats?: string[] }) => BarcodeReader;

/** The browser's own barcode reader, where it has one. */
function browserReader(): BarcodeReader | undefined {
  const Reader = (globalThis as { BarcodeDetector?: BarcodeReaderClass }).BarcodeDetector;
  return Reader === undefined ? undefined : new Reader();
}

const FRAME_MS = 250;

/**
 * The camera, read a frame at a time until a code is found; the dialog stays open for the next
 * one, so a box of serials is read without reopening it. Screens open it through `scan-field.tsx`,
 * which loads it on the press: few people of a page ever open it.
 */
export function CameraDialog({ returnFocusTo, onClose, onCode }: CameraDialogProps) {
  const t = useTranslations('scan');
  const common = useTranslations('common');
  const video = useRef<HTMLVideoElement>(null);
  const [problem, setProblem] = useState<'denied' | 'none' | undefined>();
  const [qrOnly, setQrOnly] = useState(false);
  const onCodeRef = useRef(onCode);
  useEffect(() => {
    onCodeRef.current = onCode;
  }, [onCode]);

  useEffect(() => {
    let stream: MediaStream | undefined;
    let timer: ReturnType<typeof setInterval> | undefined;
    let stopped = false;
    let last = '';
    const canvas = document.createElement('canvas');

    async function start() {
      if (!('mediaDevices' in navigator)) {
        setProblem('none');
        return;
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: 'environment' },
          audio: false,
        });
      } catch {
        setProblem('denied');
        return;
      }
      if (stopped || video.current === null) return;
      video.current.srcObject = stream;
      await video.current.play().catch(() => undefined);
      const reader = browserReader();
      setQrOnly(reader === undefined);
      const jsqr = reader === undefined ? (await import('jsqr')).default : undefined;
      timer = setInterval(() => {
        const v = video.current;
        if (v === null || v.videoWidth === 0) return;
        void (async () => {
          let code: string | undefined;
          if (reader !== undefined) {
            const found = await reader.detect(v).catch(() => []);
            code = found[0]?.rawValue;
          } else if (jsqr !== undefined) {
            canvas.width = v.videoWidth;
            canvas.height = v.videoHeight;
            const context = canvas.getContext('2d', { willReadFrequently: true });
            if (context === null) return;
            context.drawImage(v, 0, 0);
            const image = context.getImageData(0, 0, canvas.width, canvas.height);
            code = jsqr(image.data, image.width, image.height)?.data;
          }
          if (code !== undefined && code !== '' && code !== last) {
            last = code;
            onCodeRef.current(code);
          }
        })();
      }, FRAME_MS);
    }
    void start();
    return () => {
      stopped = true;
      if (timer !== undefined) clearInterval(timer);
      for (const track of stream?.getTracks() ?? []) track.stop();
    };
  }, []);

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent closeLabel={common('close')} returnFocusTo={returnFocusTo}>
        <DialogHeader>
          <DialogTitle>{t('cameraTitle')}</DialogTitle>
          <DialogDescription>{qrOnly ? t('cameraQrOnly') : t('cameraIntro')}</DialogDescription>
        </DialogHeader>
        {problem === undefined ? (
          <video
            ref={video}
            muted
            playsInline
            className="bg-surface-2 aspect-video w-full rounded-md object-cover"
          />
        ) : (
          <p role="alert" className="text-danger text-sm">
            {problem === 'denied' ? t('cameraDenied') : t('cameraNone')}
          </p>
        )}
        <Button variant="secondary" onClick={onClose}>
          {t('closeCamera')}
        </Button>
      </DialogContent>
    </Dialog>
  );
}
