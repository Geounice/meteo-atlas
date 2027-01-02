// Même maille à chaque altitude. Le vent et les cumuls peuvent être identiques.
const stations = {
  auron:     [44.2258982, 6.9303741, [1600, 2000, 2450]],
  isola2000: [44.18950,   7.14900,   [1912, 2200, 2600]],
  colmiane:  [44.07099,   7.22286,   [1500, 1700, 1900]],
  lafoux:    [44.290137,  6.569085,  [1800, 2200, 2600]],
  praloup:   [44.370151,  6.602503,  [1600, 2000, 2500]]
};
const cache = new Map();
const day = new Intl.DateTimeFormat('fr-FR', {
  timeZone:'Europe/Paris', weekday:'short', day:'numeric', month:'short'
});
const hour = new Intl.DateTimeFormat('fr-FR', { timeZone:'Europe/Paris', hour:'2-digit' });
const decimal = new Intl.NumberFormat('fr-FR', { maximumFractionDigits:1 });
const integer = new Intl.NumberFormat('fr-FR', { maximumFractionDigits:0 });
const valid = n => Number.isFinite(n) && n >= 0;
const amount = n => !valid(n) ? '—' : n > 0 && n < 0.1 ? '<0,1' : decimal.format(n);

function forecastURL([lat, lon, levels]) {
  const query = new URLSearchParams({
    latitude:levels.map(() => lat).join(','), longitude:levels.map(() => lon).join(','),
    elevation:levels.join(','), cell_selection:'nearest', models:'best_match',
    hourly:'temperature_2m,wind_speed_10m,precipitation,snowfall,snowfall_height',
    forecast_hours:25, timeformat:'unixtime'
  });
  return 'https://api.open-meteo.com/v1/forecast?' + query;
}

function render(box, levels, rows, start, onLine) {
  box.innerHTML = `
    <label class="alt-hour">
      <select aria-label="Heure de Paris, prévisions sur 24 heures"></select><span></span>
    </label>
    <table class="alt-levels" aria-label="Prévisions par altitude">
      <thead><tr>
        <th scope="col" aria-label="Altitude en mètres">Alt.<small>m</small></th>
        <th scope="col" aria-label="Température en degrés Celsius">Temp.<small>°C</small></th>
        <th scope="col" aria-label="Vent à 10 mètres en kilomètres par heure">Vent<small>km/h</small></th>
        <th scope="col" aria-label="Précipitations totales en millimètres">Précip.<small>mm</small></th>
        <th scope="col" aria-label="Neige fraîche en centimètres">Neige<small>cm</small></th>
      </tr></thead>
      <tbody></tbody>
    </table>
    <p class="alt-line" role="status"></p>
    <p class="alt-note"><a href="https://open-meteo.com/en/docs" target="_blank" rel="noopener noreferrer">Open-Meteo</a> · Sélection automatique au même point. Cumuls de l’heure précédente. — Indisponible.</p>`;
  const select = box.querySelector('select');
  const offset = box.querySelector('.alt-hour span');
  const body = box.querySelector('tbody');
  const line = box.querySelector('.alt-line');
  for (let h=0; h<=24; h++) {
    const time = (start + h*3600)*1000;
    let label = day.format(time) + ' · ' + hour.format(time);
    if (hour.format(time) === hour.format(time + 3600000)) label += ' UTC+2';
    if (hour.format(time) === hour.format(time - 3600000)) label += ' UTC+1';
    select.add(new Option(label[0].toUpperCase()+label.slice(1), String(h)));
  }
  function update() {
    const h = Number(select.value);
    const time = start + h*3600;
    offset.textContent = h ? '+' + h + ' h' : 'Sur 24 h';
    body.replaceChildren();
    let snowline = null, wet = false, dry = true;
    levels.forEach((level, index) => {
      const forecast = rows[index];
      const i = forecast?.time?.indexOf(time) ?? -1;
      const temp = forecast?.temperature_2m?.[i];
      const wind = forecast?.wind_speed_10m?.[i];
      const total = forecast?.precipitation?.[i];
      const snow = forecast?.snowfall?.[i];
      const height = forecast?.snowfall_height?.[i];
      const row = body.insertRow();
      const altitude = document.createElement('th');
      altitude.scope = 'row';
      altitude.textContent = integer.format(level);
      row.append(altitude);
      row.insertCell().textContent = Number.isFinite(temp) ? decimal.format(temp || 0) : '—';
      row.insertCell().textContent = valid(wind) ? integer.format(wind) : '—';
      row.insertCell().textContent = amount(total);
      row.insertCell().textContent = amount(snow);
      if (total !== 0) dry = false;
      // Une limite peut être fournie par temps sec. Ne tracer que si le cumul est positif.
      if (valid(total) && total > 0) {
        wet = true;
        if (valid(height) && height <= 9000) snowline ??= height;
      }
    });
    line.textContent = snowline !== null ? 'Limite pluie-neige vers ' + integer.format(snowline) + ' m'
      : wet ? 'Limite pluie-neige indisponible'
      : dry ? 'Pas de précipitations prévues' : 'Précipitations indisponibles';
    onLine(snowline);
  }
  select.onchange = update;
  update();
  return () => { select.onchange = null; };
}

export function showAltitude(box, id, onLine) {
  let closed = false, controller, timeout, unbind, displayed;
  const currentHour = () => Math.floor(Date.now()/3600000)*3600;
  function refresh() {
    if (!closed && !document.hidden && displayed && displayed !== currentHour()) load();
  }
  function state(text, retry = false) {
    const p = document.createElement('p');
    p.className = 'alt-state';
    p.setAttribute('role','status');
    p.textContent = text;
    if (retry) {
      const button = document.createElement('button');
      button.type = 'button';
      button.textContent = 'Réessayer';
      button.onclick = load;
      p.append(' ',button);
    }
    box.replaceChildren(p);
  }
  async function load() {
    if (closed) return;
    if (displayed) {
      displayed = null;
      unbind?.();
      onLine(null);
    }
    const station = stations[id];
    if (!Array.isArray(station)) {
      state('Station indisponible.');
      onLine(null);
      return;
    }
    const levels = station[2];
    const now = Date.now(), start = currentHour();
    const cached = cache.get(id);
    if (cached?.start === start && now - cached.saved < 600000) {
      displayed = start;
      unbind = render(box, levels, cached.rows, start, onLine);
      return;
    }
    state('Chargement des prévisions…');
    controller = new AbortController();
    timeout = setTimeout(() => controller.abort(), 12000);
    let rows;
    try {
      const response = await fetch(forecastURL(station), { signal:controller.signal });
      if (!response.ok) throw Error();
      const data = await response.json();
      if (Array.isArray(data)) {
        rows = levels.map(level => {
          const item = data.find(item => item?.elevation === level);
          const times = item?.hourly?.time;
          if (!Array.isArray(times) || !times.every((t,i) => Number.isInteger(t) &&
              t % 3600 === 0 && (!i || t > times[i-1]))) return null;
          const row = {time:times};
          for (const [field,unit] of Object.entries({temperature_2m:'°C', wind_speed_10m:'km/h',
              precipitation:'mm', snowfall:'cm', snowfall_height:'m'})) {
            const values = item.hourly[field];
            if (item.hourly_units?.[field] === unit && Array.isArray(values) && values.length === times.length) row[field] = values;
          }
          return row;
        });
      }
    } catch {
      if (closed) return;
      state(controller.signal.aborted ? 'Le service tarde à répondre.' : 'Connexion à Open-Meteo impossible.', true);
      onLine(null);
      return;
    } finally { clearTimeout(timeout); }
    if (closed) return;
    if (start !== currentHour()) return load();
    if (!rows?.some(row => row?.time.includes(start) &&
        [row.temperature_2m,row.wind_speed_10m,row.precipitation,row.snowfall].some(series => series?.some(Number.isFinite)))) {
      state('Prévisions indisponibles pour ces heures.', true);
      onLine(null);
      return;
    }
    displayed = start;
    cache.set(id, {start, saved:now, rows});
    unbind = render(box, levels, rows, start, onLine);
  }
  document.addEventListener('visibilitychange', refresh);
  window.addEventListener('pageshow', refresh);
  const check = setInterval(refresh,60000);
  load();
  return () => {
    closed = true;
    clearInterval(check);
    document.removeEventListener('visibilitychange',refresh);
    window.removeEventListener('pageshow',refresh);
    clearTimeout(timeout);
    controller?.abort();
    unbind?.();
  };
}
