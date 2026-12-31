import React, { useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  Map as GoogleMap,
  Pin,
  useMap,
} from '@vis.gl/react-google-maps';
import { ExternalLink, MapPin } from 'lucide-react';
import { resolveMapPreviewTarget, type LatLngLiteral } from '../../utils/mandalMap';

interface MandirMapPreviewProps {
  mapUrl: string;
  title?: string;
}

const MapRecenter: React.FC<{ center: LatLngLiteral }> = ({ center }) => {
  const map = useMap();
  const lat = center.lat;
  const lng = center.lng;

  useEffect(() => {
    if (!map) return;
    map.panTo({ lat, lng });
  }, [map, lat, lng]);

  return null;
};

export const MandirMapPreview: React.FC<MandirMapPreviewProps> = ({ mapUrl, title }) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
  const target = resolveMapPreviewTarget(mapUrl);
  const displayTitle = title?.trim() || target.label;
  const [mapUnavailable, setMapUnavailable] = useState(false);

  useEffect(() => {
    const onQuotaError = () => setMapUnavailable(true);
    window.addEventListener('gmp-quota-exceeded', onQuotaError);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuotaError);
  }, []);

  const showFallback = !apiKey || mapUnavailable;

  return (
    <div
      data-testid="settings-map-preview"
      className="overflow-hidden rounded-xl border border-gold-light bg-white shadow-sm"
    >
      {showFallback ? (
        <div className="flex h-[220px] w-full flex-col items-center justify-center gap-2.5 bg-cream px-4 text-center">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-maroon/10 text-maroon">
            <MapPin className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="space-y-0.5">
            <p className="text-sm font-bold text-maroon">{displayTitle}</p>
            <p className="text-xs text-[#6B4E3B]">
              {!apiKey
                ? 'नकाशा पूर्वावलोकन लोड करण्यासाठी Google Maps API की आवश्यक आहे.'
                : 'सध्या नकाशा पूर्वावलोकन उपलब्ध नाही. खालील दुव्यावरून Google Maps वर पहा.'}
            </p>
          </div>
          <a
            href={target.mapUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-maroon px-3.5 py-2 text-xs font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618]"
          >
            <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Google Maps वर उघडा</span>
          </a>
        </div>
      ) : (
        <div className="relative h-[280px] w-full sm:h-[320px]">
          <APIProvider apiKey={apiKey} language="mr" region="IN">
            <GoogleMap
              mapId="DEMO_MAP_ID"
              defaultCenter={target.center}
              defaultZoom={target.zoom}
              gestureHandling="cooperative"
              streetViewControl={false}
              mapTypeControl
              fullscreenControl
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              style={{ width: '100%', height: '100%' }}
            >
              <MapRecenter center={target.center} />
              <AdvancedMarker position={target.center} title={displayTitle}>
                <Pin background="#7A1D20" borderColor="#FFF9EC" glyphColor="#F5D78E" />
              </AdvancedMarker>
            </GoogleMap>
          </APIProvider>
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-gold-light/70 bg-cream/60 px-3.5 py-2.5">
        <div className="flex min-w-0 items-center gap-2">
          <MapPin className="h-4 w-4 shrink-0 text-maroon" aria-hidden="true" />
          <div className="min-w-0">
            <p className="truncate text-xs font-bold text-[#2C1810]">{displayTitle}</p>
            <p className="truncate text-[11px] text-[#6B4E3B]">{target.mapUrl}</p>
          </div>
        </div>

        <a
          href={target.mapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-lg bg-maroon px-3 py-1.5 text-xs font-semibold text-[#FFF9EC] transition hover:bg-[#5c1618]"
        >
          <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Google Maps वर उघडा</span>
        </a>
      </div>
    </div>
  );
};
