import { useEffect, useMemo, useState } from 'react';
import {
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMapView,
  Marker,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { Maximize2, X } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';

const MAP_ID = import.meta.env.VITE_GOOGLE_MAP_ID?.trim() || '';

const ESSENTIAL_COLORS = {
  mechanic: '#ef4444',
  puncture: '#f97316',
  dealership: '#a855f7',
  restaurant: '#f59e0b',
  stay: '#3b82f6',
  fuel: '#10b981',
  atm: '#06b6d4',
};

/**
 * Draws Google Maps polylines, user accuracy circle, and fits bounds to active route/markers.
 */
function GoogleOverlays({
  routes,
  selectedRouteId,
  startLocation,
  userGpsLocation,
  stops,
  essentials,
}) {
  const map = useMap();
  const mapsLib = useMapsLibrary('maps');

  useEffect(() => {
    if (!map || !mapsLib) return;

    const polylines = [];
    const ordered = [...routes].sort((a, b) =>
      a.id === selectedRouteId ? 1 : b.id === selectedRouteId ? -1 : 0
    );

    ordered.forEach((route) => {
      if (!route.coordinates?.length) return;
      const isSelected = !selectedRouteId || route.id === selectedRouteId;
      const line = new mapsLib.Polyline({
        path: route.coordinates.map(([lat, lng]) => ({ lat, lng })),
        strokeColor: route.color || '#f97316',
        strokeOpacity: isSelected ? 0.95 : 0.35,
        strokeWeight: isSelected ? 6 : 3.5,
        zIndex: isSelected ? 20 : 5,
        map,
      });
      polylines.push(line);
    });

    let gpsCircle = null;
    if (userGpsLocation?.lat && userGpsLocation?.lng) {
      gpsCircle = new mapsLib.Circle({
        center: { lat: userGpsLocation.lat, lng: userGpsLocation.lng },
        radius: Math.max(40, Math.min(userGpsLocation.accuracy || 120, 1500)),
        strokeColor: '#3b82f6',
        strokeOpacity: 0.7,
        strokeWeight: 1.5,
        fillColor: '#3b82f6',
        fillOpacity: 0.16,
        map,
      });
    }

    // Fit map bounds
    if (window.google?.maps?.LatLngBounds) {
      const bounds = new window.google.maps.LatLngBounds();
      let count = 0;

      ordered.forEach((route) => {
        const isSelected = !selectedRouteId || route.id === selectedRouteId;
        if (isSelected && route.coordinates?.length) {
          route.coordinates.forEach(([lat, lng]) => {
            bounds.extend({ lat, lng });
            count++;
          });
        }
      });

      if (startLocation?.lat && startLocation?.lng) {
        bounds.extend({ lat: startLocation.lat, lng: startLocation.lng });
        count++;
      }
      stops.forEach((s) => {
        if (s.lat && s.lng) {
          bounds.extend({ lat: s.lat, lng: s.lng });
          count++;
        }
      });
      essentials.forEach((e) => {
        if (e.lat && e.lng) {
          bounds.extend({ lat: e.lat, lng: e.lng });
          count++;
        }
      });

      if (count === 1 && startLocation?.lat) {
        map.setCenter({ lat: startLocation.lat, lng: startLocation.lng });
        map.setZoom(13);
      } else if (count > 1) {
        map.fitBounds(bounds, 40);
      }
    }

    return () => {
      polylines.forEach((p) => p.setMap(null));
      if (gpsCircle) gpsCircle.setMap(null);
    };
  }, [map, mapsLib, routes, selectedRouteId, startLocation, userGpsLocation, stops, essentials]);

  return null;
}

export default function GoogleRideMap({
  center = [18.7546, 73.4062],
  startLocation = null,
  userGpsLocation = null,
  stops = [],
  essentials = [],
  routes = [],
  selectedRouteId = null,
  onMarkerSelect = null,
  className = 'h-[420px] w-full rounded-2xl',
}) {
  const { isDark } = useTheme();
  const [fullscreen, setFullscreen] = useState(false);
  const [selectedPopup, setSelectedPopup] = useState(null);

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const defaultCenter = useMemo(
    () => ({
      lat: startLocation?.lat ?? center[0],
      lng: startLocation?.lng ?? center[1],
    }),
    [center, startLocation?.lat, startLocation?.lng]
  );

  return (
    <div
      className={
        fullscreen
          ? 'ridetrail-map-fullscreen fixed inset-0 z-[9999] bg-slate-950 p-2 sm:p-4'
          : `relative overflow-hidden border border-slate-200 dark:border-slate-800 shadow-sm ${className}`
      }
    >
      <button
        type="button"
        onClick={() => setFullscreen((f) => !f)}
        className={`absolute right-3 top-3 z-[1000] flex items-center justify-center gap-1.5 rounded-xl border shadow-lg backdrop-blur cursor-pointer transition ${
          fullscreen
            ? 'h-10 px-4 border-orange-400 bg-orange-500 text-xs font-extrabold text-white hover:bg-orange-600'
            : 'h-10 w-10 border-slate-200 bg-white/95 text-slate-800 hover:bg-white dark:border-slate-700 dark:bg-slate-900/95 dark:text-white'
        }`}
        aria-label={fullscreen ? 'Exit fullscreen map' : 'Fullscreen map'}
      >
        {fullscreen ? (
          <>
            <X className="h-4 w-4" />
            <span>Exit Map</span>
          </>
        ) : (
          <Maximize2 className="h-4 w-4" />
        )}
      </button>

      <div className="pointer-events-none absolute left-3 bottom-3 z-20 rounded-lg bg-slate-950/80 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur">
        Google Maps {MAP_ID ? '• Styled' : '• Add VITE_GOOGLE_MAP_ID for dark style'}
      </div>

      <GoogleMapView
        style={{ width: '100%', height: '100%' }}
        defaultCenter={defaultCenter}
        defaultZoom={12}
        mapId={MAP_ID || undefined}
        colorScheme={MAP_ID ? (isDark ? 'DARK' : 'LIGHT') : undefined}
        gestureHandling="greedy"
      >
        <GoogleOverlays
          routes={routes}
          selectedRouteId={selectedRouteId}
          startLocation={startLocation}
          userGpsLocation={userGpsLocation}
          stops={stops}
          essentials={essentials}
        />

        {/* Start Marker */}
        {startLocation?.lat &&
          startLocation?.lng &&
          (MAP_ID ? (
            <AdvancedMarker
              position={{ lat: startLocation.lat, lng: startLocation.lng }}
              onClick={() =>
                setSelectedPopup({
                  lat: startLocation.lat,
                  lng: startLocation.lng,
                  title: 'Start Point',
                  subtitle: startLocation.label,
                })
              }
            >
              <Pin background="#f97316" glyphColor="#ffffff" borderColor="#ffffff" />
            </AdvancedMarker>
          ) : (
            <Marker position={{ lat: startLocation.lat, lng: startLocation.lng }} />
          ))}

        {/* Stop Markers */}
        {stops.map((stop, idx) =>
          stop.lat && stop.lng ? (
            MAP_ID ? (
              <AdvancedMarker
                key={stop.id || `${stop.name}-${idx}`}
                position={{ lat: stop.lat, lng: stop.lng }}
                onClick={() => {
                  setSelectedPopup({
                    lat: stop.lat,
                    lng: stop.lng,
                    title: stop.name,
                    subtitle: stop.arrivalTimeLabel || stop.bestTimeLabel || stop.category,
                  });
                  onMarkerSelect?.(stop);
                }}
              >
                <Pin
                  background={stop.isVisited ? '#64748b' : '#f97316'}
                  borderColor="#ffffff"
                  glyphColor="#ffffff"
                  glyph={stop.isVisited ? '✓' : String(stop.order || idx + 1)}
                />
              </AdvancedMarker>
            ) : (
              <Marker
                key={stop.id || `${stop.name}-${idx}`}
                position={{ lat: stop.lat, lng: stop.lng }}
                onClick={() => onMarkerSelect?.(stop)}
              />
            )
          ) : null
        )}

        {/* Essential Markers */}
        {essentials.map((item) =>
          item.lat && item.lng ? (
            MAP_ID ? (
              <AdvancedMarker
                key={item.id}
                position={{ lat: item.lat, lng: item.lng }}
                onClick={() => {
                  setSelectedPopup({
                    lat: item.lat,
                    lng: item.lng,
                    title: item.name,
                    subtitle: `${item.category} • ${item.hours || ''}`,
                  });
                  onMarkerSelect?.(item);
                }}
              >
                <Pin
                  background={ESSENTIAL_COLORS[item.category] || '#3b82f6'}
                  borderColor="#ffffff"
                  glyphColor="#ffffff"
                />
              </AdvancedMarker>
            ) : (
              <Marker
                key={item.id}
                position={{ lat: item.lat, lng: item.lng }}
                onClick={() => onMarkerSelect?.(item)}
              />
            )
          ) : null
        )}

        {selectedPopup && (
          <InfoWindow
            position={{ lat: selectedPopup.lat, lng: selectedPopup.lng }}
            onCloseClick={() => setSelectedPopup(null)}
          >
            <div className="p-1 text-slate-900">
              <strong className="text-sm">{selectedPopup.title}</strong>
              {selectedPopup.subtitle && (
                <p className="text-xs text-slate-600 mt-0.5">{selectedPopup.subtitle}</p>
              )}
            </div>
          </InfoWindow>
        )}
      </GoogleMapView>
    </div>
  );
}
