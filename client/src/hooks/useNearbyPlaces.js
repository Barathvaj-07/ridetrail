import { useCallback } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { searchNearbyEssentials } from '../services/placesService.js';
import { haversineKm } from '../utils/geo.js';

const GOOGLE_MAPS_KEY = import.meta.env.VITE_GOOGLE_MAPS_API_KEY?.trim() || '';

export const GOOGLE_ESSENTIAL_TYPES = {
  mechanic: ['motorcycle_repair', 'car_repair'],
  dealership: ['motorcycle_dealer'],
  restaurant: ['restaurant', 'cafe'],
  stay: ['lodging'],
  fuel: ['gas_station', 'electric_vehicle_charging_station'],
  puncture: ['tire_shop', 'car_repair'],
  atm: ['atm'],
};

function useGooglePlacesClientHook() {
  const placesLib = useMapsLibrary('places');

  return useCallback(
    async (center, category = 'all', radiusMeters = 15000) => {
      if (placesLib?.Place?.searchNearby) {
        try {
          const types =
            category === 'all'
              ? ['motorcycle_repair', 'motorcycle_dealer', 'gas_station', 'restaurant', 'lodging']
              : GOOGLE_ESSENTIAL_TYPES[category] || ['restaurant'];

          const { places } = await placesLib.Place.searchNearby({
            locationRestriction: { center, radius: Math.min(radiusMeters, 50000) },
            includedPrimaryTypes: types,
            // Minimal field mask to minimize SKU cost on list queries
            fields: ['id', 'displayName', 'location', 'formattedAddress', 'primaryType'],
            maxResultCount: 20,
          });

          const mapped = (places || []).map((p) => {
            const lat = typeof p.location?.lat === 'function' ? p.location.lat() : p.location?.lat;
            const lng = typeof p.location?.lng === 'function' ? p.location.lng() : p.location?.lng;
            return {
              id: p.id,
              name: p.displayName || 'Nearby Place',
              category: category === 'all' ? p.primaryType || 'essential' : category,
              lat,
              lng,
              distanceKm:
                lat && lng ? Math.round(haversineKm(center.lat, center.lng, lat, lng) * 10) / 10 : 0,
              isOpen: true,
              hours: 'Tap place for live Google hours',
              phone: '',
              address: p.formattedAddress || '',
              services: [p.primaryType?.replace(/_/g, ' ') || 'Google Places'],
              bikerHighlight: 'Google Places (New)',
              emergency: category === 'mechanic' || category === 'puncture',
              source: 'google-places-client',
            };
          });

          return { essentials: mapped, offlineFallback: false, source: 'google-places-client' };
        } catch {
          // Fall back cleanly to backend Overpass/Google proxy
        }
      }
      return searchNearbyEssentials(center.lat, center.lng, Math.round(radiusMeters / 1000));
    },
    [placesLib]
  );
}

function useOsmFallbackHook() {
  return useCallback(
    async (center, _category = 'all', radiusMeters = 25000) =>
      searchNearbyEssentials(center.lat, center.lng, Math.round(radiusMeters / 1000)),
    []
  );
}

/**
 * Hybrid nearby places hook:
 * Uses Google Places API (New) when VITE_GOOGLE_MAPS_API_KEY is configured,
 * otherwise falls back automatically to backend Overpass/Google proxy.
 */
export const useNearbyPlaces = GOOGLE_MAPS_KEY ? useGooglePlacesClientHook : useOsmFallbackHook;
