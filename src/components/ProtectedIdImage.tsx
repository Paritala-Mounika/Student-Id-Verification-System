import { useEffect, useState } from 'react';
import { FileImage, Maximize2, X } from 'lucide-react';
import { auth } from '../lib/firebase';

interface ProtectedIdImageProps {
  src: string;
  alt: string;
  className?: string;
  allowZoom?: boolean;
}

export function ProtectedIdImage({
  src,
  alt,
  className = 'w-full h-56 object-contain bg-[#EDEBFF] rounded-xl border border-[#D8DAFA]',
  allowZoom = true,
}: ProtectedIdImageProps) {
  const [objectUrl, setObjectUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [zoomOpen, setZoomOpen] = useState(false);

  useEffect(() => {
    let active = true;
    let createdUrl: string | null = null;

    async function loadImage() {
      setLoading(true);
      setError(null);
      try {
        const user = auth.currentUser;
        if (!user) {
          throw new Error('Authentication required to view ID image.');
        }
        const token = await user.getIdToken();
        const response = await fetch(src, {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        });

        if (!response.ok) {
          throw new Error('Unable to load uploaded ID card image.');
        }

        const blob = await response.blob();
        createdUrl = URL.createObjectURL(blob);
        if (active) {
          setObjectUrl(createdUrl);
        }
      } catch (err) {
        if (active) {
          setError(err instanceof Error ? err.message : 'Image failed to load.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    if (src) {
      loadImage();
    }

    return () => {
      active = false;
      if (createdUrl) {
        URL.revokeObjectURL(createdUrl);
      }
    };
  }, [src]);

  if (loading) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center animate-pulse bg-[#EDEBFF] text-[#5A5680]`}
      >
        <FileImage className="w-7 h-7 mb-2 text-[#5146D8]" />
        <span className="text-xs font-medium">Loading secure ID image...</span>
      </div>
    );
  }

  if (error || !objectUrl) {
    return (
      <div
        className={`${className} flex flex-col items-center justify-center p-4 text-center bg-[#EDEBFF] text-[#5A5680]`}
      >
        <FileImage className="w-7 h-7 mb-2 text-[#6C63A8]" />
        <span className="text-xs font-medium">{error || 'ID image unavailable'}</span>
      </div>
    );
  }

  return (
    <>
      <div className="relative group">
        <img
          src={objectUrl}
          alt={alt}
          referrerPolicy="no-referrer"
          className={className}
        />
        {allowZoom && (
          <button
            type="button"
            onClick={() => setZoomOpen(true)}
            className="absolute bottom-2.5 right-2.5 inline-flex items-center gap-1.5 px-2.5 py-1.5 bg-[linear-gradient(135deg,#5146D8_0%,#168AAD_100%)] hover:brightness-110 text-white text-xs font-semibold rounded-lg shadow-sm transition-all cursor-pointer"
          >
            <Maximize2 className="w-3.5 h-3.5" />
            Inspect Full Image
          </button>
        )}
      </div>

      {zoomOpen && (
        <div
          className="fixed inset-0 z-50 bg-[#1E1B4B]/80 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Full ID card image inspection"
        >
          <div className="relative max-w-4xl w-full bg-white rounded-2xl border border-[#D8DAFA] overflow-hidden shadow-2xl">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#D8DAFA] bg-[#EDEBFF]">
              <span className="text-sm font-semibold text-[#1E1B4B]">{alt}</span>
              <button
                type="button"
                onClick={() => setZoomOpen(false)}
                className="w-9 h-9 rounded-lg flex items-center justify-center text-[#1E1B4B] hover:bg-white/70 cursor-pointer"
                aria-label="Close image preview"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-6 bg-[#EAF1FF] flex items-center justify-center max-h-[80vh] overflow-auto">
              <img
                src={objectUrl}
                alt={alt}
                referrerPolicy="no-referrer"
                className="max-w-full max-h-[70vh] object-contain rounded-xl shadow-sm"
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
