import { createContext, useContext, useEffect, useState } from 'react';
import { PRESET_LOCATIONS } from '../data/fallbackData.js';
import { getCurrentTimeInputString } from '../utils/geo.js';
import { useTheme } from './ThemeContext.jsx';

const RideContext = createContext(null);

export function RideProvider({ children }) {
  const { updateThemeLocation } = useTheme();
  const [startLocation, setStartLocation] = useState(PRESET_LOCATIONS[0]);
  const [userGpsLocation, setUserGpsLocation] = useState(null); // { lat, lng, accuracy }
  const [availableHours, setAvailableHours] = useState(5);
  const [startTimeStr, setStartTimeStr] = useState(() => getCurrentTimeInputString());
  const [maxDistanceKm, setMaxDistanceKm] = useState(45);
  const [itinerary, setItinerary] = useState(null);
  const [activeRouteTarget, setActiveRouteTarget] = useState(null);
  const [toast, setToast] = useState(null);

  // Keep Auto theme synchronized with current rider location
  useEffect(() => {
    if (startLocation?.lat && startLocation?.lng) {
      updateThemeLocation({ lat: startLocation.lat, lng: startLocation.lng }, false);
    }
  }, [startLocation?.lat, startLocation?.lng, updateThemeLocation]);

  useEffect(() => {
    if (userGpsLocation?.lat && userGpsLocation?.lng) {
      updateThemeLocation({ lat: userGpsLocation.lat, lng: userGpsLocation.lng }, true);
    }
  }, [userGpsLocation?.lat, userGpsLocation?.lng, updateThemeLocation]);

  const showToast = (message, type = 'info') => {
    setToast({ id: Date.now(), message, type });
    setTimeout(() => {
      setToast((curr) => (curr && curr.message === message ? null : curr));
    }, 3800);
  };

  return (
    <RideContext.Provider
      value={{
        startLocation,
        setStartLocation,
        userGpsLocation,
        setUserGpsLocation,
        availableHours,
        setAvailableHours,
        startTimeStr,
        setStartTimeStr,
        maxDistanceKm,
        setMaxDistanceKm,
        itinerary,
        setItinerary,
        activeRouteTarget,
        setActiveRouteTarget,
        toast,
        showToast,
      }}
    >
      {children}
    </RideContext.Provider>
  );
}

export function useRide() {
  const ctx = useContext(RideContext);
  if (!ctx) throw new Error('useRide must be used inside RideProvider');
  return ctx;
}
