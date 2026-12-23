import { useEffect, useMemo, useState } from 'react';
import { useZmanimSettings } from '../context/ZmanimSettingsContext';
import { useCity } from './useCity';
import { useCityId } from './useCityId';
import { useAppForegroundTick } from './useAppForegroundTick';
import { withCityCandles } from '../utils/zmanimProfile';
import { calcZmanim, ZmanimResult } from '../utils/zmanim';
import { getDailyMountainAngle } from '../utils/mountainAngle';

const DEFAULT_LAT = 31.7767;
const DEFAULT_LON = 35.2988;
const DEFAULT_LOC = 'מעלה אדומים';

/**
 * The resident's own zmanim: their method, at their GPS point if they set one
 * (else the city's), with the day's mountain angle. The zmanim screen and the
 * home card both read this, so the two cannot show different times.
 */
export function useResidentZmanim() {
  const { settings: personalSettings, citySettings, gpsLocation } = useZmanimSettings();
  // The method is the resident's; the candle-lighting minutes are the city's custom.
  const settings = useMemo(() => withCityCandles(personalSettings, citySettings), [personalSettings, citySettings]);
  const cityId = useCityId();
  const { city, loading: cityLoading } = useCity(cityId);
  const foregroundTick = useAppForegroundTick();

  const [locationName,  setLocName]       = useState(DEFAULT_LOC);
  const [lat,           setLat]           = useState(DEFAULT_LAT);
  const [lon,           setLon]           = useState(DEFAULT_LON);
  const [mountainAngle, setMountainAngle] = useState(0);
  const [tzId,          setTzId]          = useState('Asia/Jerusalem');
  const [zmanim,        setZmanim]        = useState<ZmanimResult | null>(null);
  const [now,           setNow]           = useState(new Date());

  useEffect(() => {
    if (gpsLocation) {
      setLat(gpsLocation.lat);
      setLon(gpsLocation.lon);
      setLocName(gpsLocation.name);
      setTzId(gpsLocation.timezone);
      // The point is part of the key, so moving to another place the same day recomputes.
      const gpsKey = `gps:${gpsLocation.lat.toFixed(4)},${gpsLocation.lon.toFixed(4)}`;
      getDailyMountainAngle(gpsKey, gpsLocation.lat, gpsLocation.lon, null, new Date())
        .then(setMountainAngle).catch(() => setMountainAngle(0));
      return;
    }
    if (!city) return;
    setLat(city.latitude);
    setLon(city.longitude);
    setLocName(city.name);
    if (city.timezone) setTzId(city.timezone);
    getDailyMountainAngle(
      city.id, city.latitude, city.longitude, city.elevation ?? null, new Date()
    ).then(setMountainAngle).catch(() => setMountainAngle(0));
  }, [city, gpsLocation]);

  useEffect(() => {
    const tick = () => {
      const d = new Date();
      setNow(d);
      setZmanim(calcZmanim(d, lat, lon, settings, tzId, 0, mountainAngle));
    };
    tick();
    const id = setInterval(tick, 60_000);
    return () => clearInterval(id);
  }, [lat, lon, tzId, mountainAngle, settings, foregroundTick]);

  /** The same calculation for another date. */
  const zmanimOn = useMemo(
    () => (date: Date) => calcZmanim(date, lat, lon, settings, tzId, 0, mountainAngle),
    [lat, lon, tzId, mountainAngle, settings],
  );

  return { zmanim, zmanimOn, now, settings, city, cityLoading, locationName };
}
