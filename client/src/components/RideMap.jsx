import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Circle,
  MapContainer,
  Marker,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from 'react-leaflet';
import L from 'leaflet';
import { MarkerClusterGroup } from 'leaflet.markercluster';
import { Maximize2, Minimize2, X } from 'lucide-react';
import { useTheme } from '../context/ThemeContext.jsx';
import GoogleRideMap from './GoogleRideMap.jsx';

const GOOGLE_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';
const MAPTILER_KEY = import.meta.env.VITE_MAPTILER_KEY?.trim();
const MAPBOX_TOKEN = import.meta.env.VITE_MAPBOX_TOKEN?.trim();

function getTileConfig(isDark) {
  if (MAPTILER_KEY) {
    return {
      url: isDark
        ? `https://api.maptiler.com/maps/streets-v2-dark/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`
        : `https://api.maptiler.com/maps/streets-v2/{z}/{x}/{y}.png?key=${MAPTILER_KEY}`,
      attribution: '&copy; MapTiler &copy; OpenStreetMap contributors',
    };
  }
  if (MAPBOX_TOKEN) {
    return {
      url: isDark
        ? `https://api.mapbox.com/styles/v1/mapbox/dark-v11/tiles/{z}/{x}/{y}?access_token=${MAPBOX_TOKEN}`
        : `https://api.mapbox.com/styles/v1/mapbox/outdoors-v12/tiles/{z}/{x}/{y}?access_token=${MAPBOX_TOKEN}`,
      attribution: '&copy; Mapbox &copy; OpenStreetMap contributors',
    };
  }
  return {
    url: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
    attribution: '&copy; OpenStreetMap contributors',
  };
}

const ESSENTIAL_COLORS = {
  mechanic: '#ef4444',
  puncture: '#f97316',
  dealership: '#a855f7',
  restaurant: '#f59e0b',
  stay: '#3b82f6',
  fuel: '#10b981',
  atm: '#06b6d4',
};

const ESSENTIAL_EMOJI = {
  mechanic: '🔧',
  puncture: '🛞',
  dealership: '🏍️',
  restaurant: '☕',
  stay: '🛏️',
  fuel: '⛽',
  atm: '🏧',
};

function createPinIcon({ label, color, visited = false, isStart = false, emoji = null }) {
  if (isStart) {
    return L.divIcon({
      className: 'custom-start-pin',
      html: `<div style="position:relative;width:34px;height:34px;display:flex;align-items:center;justify-content:center;">
        <span class="ride-pulse" style="position:absolute;inset:0;border-radius:9999px;background:rgba(249,115,22,0.35);"></span>
        <span style="position:relative;width:22px;height:22px;border-radius:9999px;background:#f97316;border:3px solid #fff;box-shadow:0 4px 12px rgba(0,0,0,0.4);"></span>
      </div>`,
      iconSize: [34, 34],
      iconAnchor: [17, 17],
    });
  }

  if (emoji) {
    return L.divIcon({
      className: 'custom-ess-pin',
      html: `<div style="width:32px;height:32px;border-radius:10px;background:${color};border:2px solid #fff;display:flex;align-items:center;justify-content:center;font-size:15px;box-shadow:0 4px 10px rgba(0,0,0,0.35);">${emoji}</div>`,
      iconSize: [32, 32],
      iconAnchor: [16, 16],
    });
  }

  const bg = visited ? '#64748b' : color || '#f97316';
  const badge = visited ? '✓' : label;
  return L.divIcon({
    className: 'custom-stop-pin',
    html: `<div style="width:32px;height:32px;border-radius:9999px;background:${bg};color:#fff;font-weight:700;font-size:13px;border:2.5px solid #fff;display:flex;align-items:center;justify-content:center;box-shadow:0 4px 12px rgba(0,0,0,0.4);opacity:${visited ? 0.85 : 1};">${badge}</div>`,
    iconSize: [32, 32],
    iconAnchor: [16, 16],
  });
}

function MapBoundsController({ center, boundsPoints, fullscreen }) {
  const map = useMap();

  useEffect(() => {
    setTimeout(() => map.invalidateSize(), 150);
  }, [fullscreen, map]);

  useEffect(() => {
    if (boundsPoints.length === 1) {
      map.setView(boundsPoints[0], 13, { animate: true });
    } else if (boundsPoints.length > 1) {
      map.fitBounds(L.latLngBounds(boundsPoints), { padding: [36, 36], maxZoom: 13 });
    } else if (center) {
      map.setView(center, 11);
    }
  }, [boundsPoints, center, map]);

  return null;
}

function ClusteredEssentialsLayer({ essentials, onMarkerSelect }) {
  const map = useMap();
  const clusterRef = useRef(null);

  useEffect(() => {
    if (!map) return;
    if (clusterRef.current) {
      map.removeLayer(clusterRef.current);
    }

    const group = new MarkerClusterGroup({
      chunkedLoading: true,
      maxClusterRadius: 48,
      showCoverageOnHover: false,
    });

    essentials.forEach((item) => {
      if (!item.lat || !item.lng) return;
      const marker = L.marker([item.lat, item.lng], {
        icon: createPinIcon({
          color: ESSENTIAL_COLORS[item.category] || '#64748b',
          emoji: ESSENTIAL_EMOJI[item.category] || '📍',
        }),
      });
      marker.bindPopup(
        `<div style="min-width:170px">
          <strong>${item.name}</strong><br/>
          <span style="font-size:12px;text-transform:capitalize;">${item.category}</span><br/>
          <span style="font-size:11px;opacity:0.8">${item.hours || ''}</span>
        </div>`
      );
      if (onMarkerSelect) {
        marker.on('click', () => onMarkerSelect(item));
      }
      group.addLayer(marker);
    });

    map.addLayer(group);
    clusterRef.current = group;

    return () => {
      if (clusterRef.current) {
        map.removeLayer(clusterRef.current);
      }
    };
  }, [map, essentials, onMarkerSelect]);

  return null;
}

function LeafletRideMap({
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

  useEffect(() => {
    if (!fullscreen) return;
    const onKeyDown = (e) => {
      if (e.key === 'Escape') setFullscreen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [fullscreen]);

  const tile = getTileConfig(isDark);

  const boundsPoints = useMemo(() => {
    const pts = [];
    routes.forEach((route) => {
      const isSelected = !selectedRouteId || route.id === selectedRouteId;
      if (isSelected && route.coordinates?.length) {
        route.coordinates.forEach((c) => pts.push(c));
      }
    });
    if (startLocation?.lat && startLocation?.lng) {
      pts.push([startLocation.lat, startLocation.lng]);
    }
    stops.forEach((s) => {
      if (s.lat && s.lng) pts.push([s.lat, s.lng]);
    });
    essentials.forEach((e) => {
      if (e.lat && e.lng) pts.push([e.lat, e.lng]);
    });
    return pts;
  }, [routes, selectedRouteId, startLocation, stops, essentials]);

  const orderedRoutes = useMemo(
    () =>
      [...routes].sort((a, b) =>
        a.id === selectedRouteId ? 1 : b.id === selectedRouteId ? -1 : 0
      ),
    [routes, selectedRouteId]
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
        title={fullscreen ? 'Exit fullscreen (Esc)' : 'Fullscreen map'}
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

      <div className="pointer-events-none absolute left-3 bottom-3 z-[400] rounded-lg bg-slate-950/75 px-2.5 py-1 text-[10px] font-bold text-white backdrop-blur">
        OSM / Leaflet (Hybrid Fallback)
      </div>

      <MapContainer
        center={center}
        zoom={11}
        className="h-full w-full rounded-2xl"
        aria-label="Interactive RideTrail map"
      >
        <TileLayer key={tile.url} url={tile.url} attribution={tile.attribution} />

        <MapBoundsController center={center} boundsPoints={boundsPoints} fullscreen={fullscreen} />

        {orderedRoutes.map((route) => {
          if (!route.coordinates?.length) return null;
          const isSelected = !selectedRouteId || route.id === selectedRouteId;
          return (
            <Polyline
              key={route.id}
              positions={route.coordinates}
              pathOptions={{
                color: route.color || '#f97316',
                weight: isSelected ? 6 : 3.5,
                opacity: isSelected ? 0.95 : 0.38,
                dashArray: isSelected ? undefined : '6 8',
              }}
            />
          );
        })}

        {userGpsLocation?.lat && userGpsLocation?.lng && (
          <Circle
            center={[userGpsLocation.lat, userGpsLocation.lng]}
            radius={Math.max(40, Math.min(userGpsLocation.accuracy || 120, 1500))}
            pathOptions={{
              color: '#3b82f6',
              fillColor: '#3b82f6',
              fillOpacity: 0.16,
              weight: 1.5,
            }}
          />
        )}

        {startLocation?.lat && startLocation?.lng && (
          <Marker
            position={[startLocation.lat, startLocation.lng]}
            icon={createPinIcon({ isStart: true })}
          >
            <Popup>
              <div className="min-w-[140px]">
                <strong>Start Point</strong>
                <br />
                <span className="text-xs">{startLocation.label || 'Current Location'}</span>
              </div>
            </Popup>
          </Marker>
        )}

        {stops.map((stop, idx) =>
          stop.lat && stop.lng ? (
            <Marker
              key={stop.id || `${stop.name}-${idx}`}
              position={[stop.lat, stop.lng]}
              icon={createPinIcon({
                label: String(stop.order || idx + 1),
                color: '#f97316',
                visited: Boolean(stop.isVisited),
              })}
              eventHandlers={{
                click: () => onMarkerSelect?.(stop),
              }}
            >
              <Popup>
                <div className="min-w-[160px]">
                  {stop.isVisited && (
                    <span className="block text-[11px] font-bold text-emerald-500">✓ Visited</span>
                  )}
                  <strong>{stop.name}</strong>
                  <br />
                  <span className="text-xs opacity-80">
                    {stop.arrivalTimeLabel || stop.bestTimeLabel || ''}
                  </span>
                </div>
              </Popup>
            </Marker>
          ) : null
        )}

        {essentials.length > 0 && (
          <ClusteredEssentialsLayer essentials={essentials} onMarkerSelect={onMarkerSelect} />
        )}
      </MapContainer>
    </div>
  );
}

/**
 * Hybrid RideMap:
 * Renders Google Maps (@vis.gl/react-google-maps) when VITE_GOOGLE_MAPS_API_KEY is set,
 * otherwise falls back automatically to Leaflet + OpenStreetMap.
 */
export default function RideMap(props) {
  if (GOOGLE_MAPS_KEY) {
    return <GoogleRideMap {...props} />;
  }
  return <LeafletRideMap {...props} />;
}
