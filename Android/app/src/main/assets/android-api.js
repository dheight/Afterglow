'use strict';

(() => {
  async function request(url, parameters) {
    const response = await fetch(url + '?' + new URLSearchParams(parameters), {
      signal: AbortSignal.timeout(10000),
    });
    if (!response.ok) throw new Error('Open-Meteo is unavailable.');
    return response.json();
  }

  window.overlayAPI = Object.freeze({
    async fetchWidget(type, args) {
      if (type === 'jellyfinThemeArtwork') return {};
      if (type === 'weatherSearch') {
        const name = args?.name?.trim();
        if (!name || name.length < 2 || name.length > 100) throw new Error('Enter a city name between 2 and 100 characters.');
        return request('https://geocoding-api.open-meteo.com/v1/search', { name, count: 6, language: 'en' });
      }
      if (type !== 'weather') throw new Error('This feed is unavailable on Android.');
      const { latitude, longitude } = args ?? {};
      if (!Number.isFinite(latitude) || Math.abs(latitude) > 90 ||
          !Number.isFinite(longitude) || Math.abs(longitude) > 180) throw new Error('Invalid weather coordinates.');

      const data = await request('https://api.open-meteo.com/v1/forecast', {
        latitude, longitude, timezone: 'auto', forecast_days: 3, temperature_unit: 'fahrenheit',
        current: 'temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m',
        daily: 'sunrise,sunset,temperature_2m_max,temperature_2m_min,weather_code',
      });
      if (!data.current || !data.daily) throw new Error('Open-Meteo returned incomplete weather data.');
      return data;
    },
  });
})();
