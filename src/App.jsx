import { useState, useEffect } from 'react';
import './App.css';

const weatherCodeMap = {
  0: 'Clear sky',
  1: 'Mostly clear',
  2: 'Partly cloudy',
  3: 'Overcast',
  45: 'Fog',
  48: 'Depositing rime fog',
  51: 'Light drizzle',
  53: 'Moderate drizzle',
  55: 'Dense drizzle',
  56: 'Light freezing drizzle',
  57: 'Dense freezing drizzle',
  61: 'Slight rain',
  63: 'Moderate rain',
  65: 'Heavy rain',
  66: 'Light freezing rain',
  67: 'Heavy freezing rain',
  71: 'Slight snow fall',
  73: 'Moderate snow fall',
  75: 'Heavy snow fall',
  77: 'Snow grains',
  80: 'Slight rain showers',
  81: 'Moderate rain showers',
  82: 'Violent rain showers',
  85: 'Slight snow showers',
  86: 'Heavy snow showers',
  95: 'Thunderstorm',
  96: 'Thunderstorm with slight hail',
  99: 'Thunderstorm with heavy hail'
};

function App() {
  const [query, setQuery] = useState('Lagos');
  const [place, setPlace] = useState('Lagos, NG');
  const [weather, setWeather] = useState(null);
  const [hourly, setHourly] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [suggestions, setSuggestions] = useState([]);
  const [showSuggestions, setShowSuggestions] = useState(false);
  const [selectedLocation, setSelectedLocation] = useState(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const initialCity = params.get('city') || 'Lagos';
    handleCitySearch(initialCity);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (query.trim().length < 3) {
      setSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const geoUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
        geoUrl.searchParams.set('name', query.trim());
        geoUrl.searchParams.set('count', '5');
        const res = await fetch(geoUrl, { signal: controller.signal });
        if (!res.ok) throw new Error('suggestions failed');
        const data = await res.json();
        if (!data.results) {
          setSuggestions([]);
          return;
        }
        const formatted = data.results.map((item) => ({
          latitude: item.latitude,
          longitude: item.longitude,
          label: `${item.name}${item.admin1 ? `, ${item.admin1}` : ''}${item.country_code ? `, ${item.country_code}` : ''}`,
          country: item.country_code,
          admin1: item.admin1,
          isProvince: item.admin1?.toLowerCase() === item.name?.toLowerCase()
        }));
        formatted.sort((a, b) => {
          const target = query.trim().toLowerCase();
          const score = (entry) => {
            const matchesName = entry.label.toLowerCase().startsWith(target);
            const isCanadaOntario =
              target === 'ontario' && entry.country === 'CA' && (entry.admin1 === 'Ontario' || entry.isProvince);
            return (isCanadaOntario ? 2 : 0) + (matchesName ? 1 : 0);
          };
          return score(b) - score(a);
        });
        setSuggestions(formatted);
      } catch (err) {
        if (err.name !== 'AbortError') {
          console.error(err);
          setSuggestions([]);
        }
      }
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [query]);

  async function fetchWeather({ latitude, longitude, label }) {
    setLoading(true);
    setError('');
    try {
      const url = new URL('https://api.open-meteo.com/v1/forecast');
      url.searchParams.set('latitude', latitude);
      url.searchParams.set('longitude', longitude);
      url.searchParams.set('current', 'temperature_2m,relative_humidity_2m,apparent_temperature,weather_code,wind_speed_10m');
      url.searchParams.set('hourly', 'temperature_2m');
      url.searchParams.set('forecast_days', '3');
      url.searchParams.set('timezone', 'auto');

      const res = await fetch(url);
      if (!res.ok) throw new Error('Weather request failed');
      const data = await res.json();

      setWeather({
        label,
        temperature: data.current?.temperature_2m,
        feelsLike: data.current?.apparent_temperature,
        humidity: data.current?.relative_humidity_2m,
        wind: data.current?.wind_speed_10m,
        code: data.current?.weather_code,
        updated: data.current_units ? data.current.time : new Date().toISOString()
      });
      setError('');

      const nextHours = data.hourly?.temperature_2m?.slice(0, 12) || [];
      setHourly(nextHours.map((temp, idx) => ({
        temp,
        time: data.hourly.time[idx]
      })));
    } catch (err) {
      console.error(err);
      setError('Could not fetch weather. Try again.');
    } finally {
      setLoading(false);
    }
  }

  const handleInputChange = (value) => {
    setQuery(value);
    setShowSuggestions(true);
    setSelectedLocation(null);
  };

  const handleSuggestionSelect = async (item) => {
    setQuery(item.label);
    setShowSuggestions(false);
    setSelectedLocation(item);
    setError('');
    await fetchWeather(item);
  };

  async function handleCitySearch(city) {
    const target = city || query;
    if (!target.trim()) return;

    // If user selected from dropdown, reuse stored coordinates.
    if (selectedLocation && selectedLocation.label === target) {
      setShowSuggestions(false);
      setError('');
      await fetchWeather(selectedLocation);
      return;
    }

    setLoading(true);
    setError('');
    setShowSuggestions(false);
    setSelectedLocation(null);
    try {
      const geoUrl = new URL('https://geocoding-api.open-meteo.com/v1/search');
      geoUrl.searchParams.set('name', target.trim());
      geoUrl.searchParams.set('count', '1');
      const res = await fetch(geoUrl);
      if (!res.ok) throw new Error('Geocoding request failed');
      const data = await res.json();
      if (!data.results?.length) throw new Error('City not found');
      const { latitude, longitude, name, admin1, country_code } = data.results[0];
      const label = `${name}${admin1 ? `, ${admin1}` : ''}${country_code ? `, ${country_code}` : ''}`;
      const payload = { latitude, longitude, label };
      setPlace(label);
      setQuery(label);
      setSelectedLocation(payload);
      await fetchWeather(payload);
      setError('');
    } catch (err) {
      console.error(err);
      setError(err.message || 'Unable to find that place');
      setLoading(false);
    }
  }

  function handleGeolocate() {
    if (!navigator.geolocation) {
      setError('Geolocation not supported on this device.');
      return;
    }
    setLoading(true);
    navigator.geolocation.getCurrentPosition(
      async position => {
        const { latitude, longitude } = position.coords;
        setPlace('Your location');
        await fetchWeather({ latitude, longitude, label: 'Your location' });
      },
      err => {
        console.error(err);
        setError('Could not access your location.');
        setLoading(false);
      },
      { enableHighAccuracy: true }
    );
  }

  return (
    <div className="app">
      <header>
        <h1>Weather Glance</h1>
        <p>Quick weather snapshots, optimized for your phone.</p>
      </header>

      <section className="controls">
        <div className="input-row">
          <div className="input-wrapper">
            <input
              type="text"
              placeholder="Search city..."
              value={query}
              onChange={(e) => handleInputChange(e.target.value)}
              onFocus={() => setShowSuggestions(true)}
            />
            {showSuggestions && suggestions.length > 0 && (
              <ul className="suggestions">
                {suggestions.map((item) => (
                  <li
                    key={`${item.label}-${item.latitude}-${item.longitude}`}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      handleSuggestionSelect(item);
                    }}
                  >
                    {item.label}
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button onClick={() => handleCitySearch()} disabled={loading}>
            {loading ? '…' : 'Go'}
          </button>
        </div>
        <button className="ghost" onClick={handleGeolocate} disabled={loading}>
          Use my location
        </button>
      </section>

      {error && <p className="error">{error}</p>}

      {weather && (
        <section className="current-card">
          <div>
            <p className="label">{weather.label}</p>
            <p className="temp">{Math.round(weather.temperature)}°C</p>
            <p className="desc">{weatherCodeMap[weather.code] || '—'}</p>
          </div>
          <div className="meta">
            <div>
              <span>Feels like</span>
              <strong>{Math.round(weather.feelsLike)}°C</strong>
            </div>
            <div>
              <span>Humidity</span>
              <strong>{weather.humidity}%</strong>
            </div>
            <div>
              <span>Wind</span>
              <strong>{weather.wind} km/h</strong>
            </div>
          </div>
        </section>
      )}

      {hourly.length > 0 && (
        <section className="forecast">
          <h3>Next hours</h3>
          <div className="scroll-row">
            {hourly.map((item) => (
              <div key={item.time} className="hour-card">
                <span>{new Date(item.time).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                <strong>{Math.round(item.temp)}°C</strong>
              </div>
            ))}
          </div>
        </section>
      )}

      <footer>
        <small>Powered by Open-Meteo · Built with Vite + React</small>
      </footer>
    </div>
  );
}

export default App;
