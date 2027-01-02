'use strict';

// The resort's snow report always refers to the ski area. Only the point forecast
// follows the selected elevation. Source links remain usable if a data service fails.
const skiResorts = {
  colmiane: {
    slug: 'la-colmiane', forecast: 'la-colmiane/061531',
    bulletin: 'https://colmiane.com/bulletin-d-enneigement.html',
    map: 'https://colmiane.com/images/activites/Panneau-pistes-LaColmiane-BD.pdf',
    mapDetail: 'La Colmiane · PDF'
  },
  auron: {
    slug: 'auron', forecast: 'auron/061201',
    bulletin: 'https://hiver.auron.com/bulletin-des-pistes/',
    map: 'https://hiver.auron.com/wp-content/uploads/2026/11/auron-plan-pistes-2026-2027-v10.png',
    mapDetail: 'Auron · Hiver 2026–2027'
  },
  isola2000: {
    slug: 'isola-2000', forecast: 'isola/060731',
    bulletin: 'https://isola2000.com/informations-meteo-et-etat-des-pistes/',
    map: 'https://isola2000.com/wp-content/uploads/2026/12/guide-pratique-hiver-web.pdf#page=10',
    mapDetail: 'Isola 2000 · Guide hiver, pages 10 et 11'
  },
  lafoux: {
    alpes04:true,
    slug: 'la-foux-d-allos', forecast: 'val-d-allos-1800m-la-foux/040062',
    bulletin: 'https://www.valdallos.com/piste-val-d-allos-la-foux.html',
    map: 'https://www.valdallos.com/medias/images/info_pages/plan-des-pistes-val-dallos-la-foux-dallos-3895.jpg',
    mapDetail: 'La Foux d’Allos · Image'
  },
  praloup: {
    alpes04:true,
    slug: 'pra-loup', forecast: 'praloup/042261',
    bulletin: 'https://www.praloup.ski/fr/ouverture-pistes',
    map: 'https://www.praloup.ski/media/v/645cfcb00c/download/praloupb2c/cms/media/Plan%20des%20pistes/Plan%20des%20pistes%20Praloup-2026-2027.pdf',
    mapDetail: 'Pra Loup · Hiver 2026–2027'
  }
};
const skiFeed = 'https://api.skiradar.fr/api/v1/geo-feed?niche=montagne&massif=alpes-du-sud';
const skiLevels = [
  ['vertes','Vertes','#63e599'], ['bleues','Bleues','#56b7ff'],
  ['rouges','Rouges','#ff747d'], ['noires','Noires','#101622']
];

function stationWebcams(){
 const photo=(name,key)=>({name,url:'https://www.trinum.com/ibox/ftpcam/'+key+'.jpg'});
 const video=(name,url)=>({name,url,video:true});
 const panorama=(name,url)=>({...video(name,url),panorama:true});
 const colmiane=(name,n)=>video(name,'https://g0.ipcamlive.com/player/player.php?alias=colmiane'+n);
 return new Map([
  ['colmiane',{source:'https://colmiane.axess.shop/fr/Home',views:[
   colmiane('Plateau',4),colmiane('Départ du télésiège',3),colmiane('Sommet du Pic',2),colmiane('L’Orange',1)
  ]}],
  ['auron',{source:'https://www.stationsnicecotedazur.com/fr/webcam/auron/',views:[
   photo('Village','auron_village'),photo('Chastellares','auron_depart-las-donnas'),
   photo('Blainon','auron_blainon'),photo('Berchia','auron_berchia')
  ]}],
  ['isola2000',{source:'https://www.stationsnicecotedazur.com/fr/webcam/isola-2000/',views:[
   photo('Chastillon','isola-2000_station'),photo('Centre station','isola-2000_centre-station'),
   photo('Front de neige','isola-2000_front-de-neige'),
   video('Vidéo · Front de neige','https://camstreamer.com/embed/m7H1OXz3Q89jxiGdcZDs4lAY9KxubSJrkDMsnUEk'),
   photo('Tête Cabane','isola-2000_tete-cabane'),photo('Sistron','isola-2000_sistron')
  ]}],
  ['lafoux',{source:'https://www.valdallos.com/webcams.html',views:[
   panorama('Centre station','https://app.webcam-hd.com/valdallos/centre-station'),
   panorama('Départ Marin Pascal','https://app.webcam-hd.com/valdallos/front-de-neige'),
   panorama('Sommet Marin Pascal','https://app.webcam-hd.com/valdallos/sommet-marin-pascal'),
   panorama('Départ Observatoire','https://app.webcam-hd.com/valdallos/observatoire')
  ]}],
  ['praloup',{source:'https://www.praloup.com/webcams/',views:[
   panorama('Station','https://www.skaping.com/pra-loup/station'),
   panorama('Clos du Serre','https://www.skaping.com/pra-loup/molanes'),
   panorama('Peguieou','https://www.skaping.com/pra-loup/peguieou')
  ]}]
 ])
}

function parseSnow(feed, slug, now) {
  if (!Array.isArray(feed?.stations)) return null;
  const snow = feed.stations.find(s => s?.id === slug)?.neige;
  if (typeof snow?.releveLe !== 'string' || !/(?:Z|[+-]\d\d:\d\d)$/.test(snow.releveLe)) return null;
  const time = Date.parse(snow.releveLe);
  if (!Number.isFinite(time) || time > now || now - time >= 48*3600000) return null;
  function pair(n, total) {
    return Number.isInteger(n) && Number.isInteger(total) && n >= 0 && n <= total && total > 0
      ? [n, total] : null;
  }
  const runs = pair(snow.pistesOuvertes, snow.pistesTotal);
  const lifts = pair(snow.remonteesOuvertes, snow.remonteesTotal);
  const colors = skiLevels.map(([key]) => {
    const row = snow.pistesParNiveau?.[key];
    return pair(row?.ouvertes, row?.total);
  });
  const consistent = runs && colors.every(Boolean) &&
    runs.every((value, i) => value === colors.reduce((sum, p) => sum + p[i], 0));
  const depth = n => Number.isFinite(n) && n >= 0 ? n : null;
  const lower = depth(snow.basCm), upper = depth(snow.hautCm);
  if (!runs && !lifts && lower === null && upper === null) return null;
  const last = Date.parse(String(snow.derniereChute || '').slice(0,10) + 'T12:00Z');
  const source = snow.source === 'anmsm' ? 'ANMSM' : snow.source === 'meteo-france-nivo' ? 'Météo-France' :
    ['Lumiplan','DigiSnow','LiftRadar'].includes(snow.editeur) ? snow.editeur : '';
  return {time, runs, lifts, lower, upper, source, last, colors: consistent ? colors : []};
}

function chooseSnow(feed,resort,regional,now=Date.now()) {
  const general=parseSnow(feed,resort.slug,now);
  if (!resort.alpes04||!regional) return general;
  const local=parseSnow({stations:[{id:resort.slug,neige:regional}]},resort.slug,now);
  if (!local||!local.source) return general;
  // Conserver l'heure et la provenance d'un bulletin unique, avec priorité aux bilans chiffrés.
  if (!general||(!general.runs&&local.runs)||(!general.lifts&&local.lifts)||
      (local.time>=general.time&&(local.runs||!general.runs))) return {...local,official:true};
  return general;
}
function skiWeatherURL(point) {
  const params = new URLSearchParams({
    models:'meteofrance_arome_france', latitude:point.lat, longitude:point.lon,
    elevation:Number.isFinite(point.elevation) ? point.elevation : 'nan',
    hourly:'temperature_2m,weather_code,is_day',
    daily:'temperature_2m_min,temperature_2m_max,precipitation_sum,snowfall_sum,wind_gusts_10m_max',
    timezone:'Europe/Paris', forecast_days:1
  });
  return 'https://api.open-meteo.com/v1/forecast?' + params;
}

function skiDay(data, day, wxText) {
  const {hourly, daily, hourly_units:hourUnits, daily_units:dayUnits} = data;
  if (daily?.time?.[0] !== day || !Array.isArray(hourly?.time) ||
      (hourUnits && hourUnits.temperature_2m !== '°C')) return null;
  const periods = [];
  for (const hour of ['09','13','17']) {
    const i = hourly.time.indexOf(day+'T'+hour+':00');
    if (i < 0) continue;
    const temp = hourly.temperature_2m?.[i], code = hourly.weather_code?.[i];
    if (!Number.isFinite(temp) || !Number.isInteger(code)) continue;
    periods.push({hour:Number(hour), temp:Math.round(temp), code, sky:wxText(code), day:hourly.is_day?.[i] !== 0});
  }
  if (!periods.length) return null;
  const [min,max,rainSnow,snow,gust] = Object.entries({
    temperature_2m_min:'°C',temperature_2m_max:'°C',precipitation_sum:'mm',snowfall_sum:'cm',wind_gusts_10m_max:'km/h'
  }).map(([key,unit]) => !dayUnits || dayUnits[key] === unit ? daily[key]?.[0] : null);
  const phrases = [];
  const degrees = value => (Math.round(value) < 0 ? 'moins ' : '') + Math.abs(Math.round(value)) + (Math.abs(Math.round(value)) <= 1 ? ' degré' : ' degrés');
  const amount = n => n.toLocaleString('fr-FR',{maximumFractionDigits:1});
  const range = Number.isFinite(min) && Number.isFinite(max);
  if (Number.isFinite(snow) && snow > 0) phrases.push('Il pourrait tomber '+(snow < 0.1 ? 'moins de 0,1' : amount(snow))+' cm de neige.');
  if (Number.isFinite(rainSnow) && (rainSnow > 0 || rainSnow === 0 && !(snow > 0)))
    phrases.push(rainSnow === 0 ? 'Pas de précipitations prévues.' : (rainSnow < 0.1 ? 'Moins de 0,1' : amount(rainSnow))+' mm de précipitations au total dans la journée.');
  if (Number.isFinite(gust) && gust >= 0) phrases.push('Rafales jusqu’à '+Math.round(gust)+' km/h.');
  const summary = (range ? 'De '+Math.round(min)+' à '+Math.round(max)+' °C. ' : '')+phrases.join(' ');
  const voice = periods.map(t => 'À '+t.hour+' heures, '+t.sky.toLowerCase()+', '+degrees(t.temp)+'.').join(' ')
    + (range ? ' Minimum de '+degrees(min)+', maximum de '+degrees(max)+'.' : '')
    + ' ' + phrases.join(' ').replace(' km/h',' kilomètres par heure').replace(' cm',' centimètres').replace(' mm',' millimètres');
  return {periods, summary, voice};
}

function initStationPanel({$,dateKey,hourFormatter,wxText,wxIcon}) {
  const panel = $('skiPanel'), jump = $('skiJump'), listen = $('skiListen');
  const overview=$('skiOverview'), counts=$('previewCounts');
  // Un fichier personnel ne transite jamais par le serveur ou le stockage du site.
  const input=$('bulletinFile'), reader=$('bulletinReader'), photo=$('bulletinPhoto');
  let fileURL, fileVersion=0;
  function forgetFile() {
    fileVersion++;
    reader.hidden=photo.hidden=true;
    photo.removeAttribute('src');
    $('readBulletin').removeAttribute('href');
    if (fileURL) URL.revokeObjectURL(fileURL);
    fileURL=null;
    $('bulletinMessage').textContent='';
    $('chooseBulletin').hidden=$('bulletinHelp').hidden=false;
    input.value='';
  }
  $('forgetBulletin').onclick=()=>{forgetFile();input.focus({preventScroll:true});};
  input.onchange=async()=>{
    const file=input.files[0];
    if (!file) return;
    const token=++fileVersion;
    try {
      const header=new Uint8Array(await file.slice(0,8).arrayBuffer());
      if (token!==fileVersion) return;
      const starts=(...bytes)=>bytes.every((b,i)=>header[i]===b);
      const type=starts(37,80,68,70,45)?'application/pdf':
        starts(255,216,255)?'image/jpeg':starts(137,80,78,71,13,10,26,10)?'image/png':null;
      if (!type) throw Error();
      fileURL=URL.createObjectURL(file.slice(0,file.size,type));
      $('bulletinMessage').textContent='Mon document · '+file.name;
      $('chooseBulletin').hidden=$('bulletinHelp').hidden=true;
      reader.hidden=false;
      $('readBulletin').href=fileURL;
      if (type!=='application/pdf') {photo.src=fileURL;photo.hidden=false;}
      $('readBulletin').focus({preventScroll:true});
    } catch {
      forgetFile();
      $('bulletinMessage').textContent='Choisis un bulletin au format PDF, JPEG ou PNG.';
    }
  };
  let regional;
  window.addEventListener('message',event=>{
    if (event.origin!==location.origin||!active||event.source!==$('planHolder').firstElementChild?.contentWindow) return;
    const msg=event.data;
    if (msg?.kind!=='station-report'||msg.id!==active.id||!skiResorts[active.id]?.alpes04) return;
    regional=msg.neige;
    $('areaLink').textContent=msg.link||'Liaison Espace Lumière · Voir la station ↗';
    showSnow(cache.get(skiFeed)?.data,skiResorts[active.id]);
  });
  function loadPreview(point) {
    regional=null;
    const holder=$('planHolder');
    const station=skiResorts[point?.id];
    const department=station?.alpes04?'04':'06';
    if ($('bulletinDep').textContent!==department) forgetFile();
    $('bulletinDep').textContent=department;
    $('bulletinByline').textContent=department==='04'?'Météo-France · Alpes-de-Haute-Provence':'Météo-France · Alpes-Maritimes';
    $('fouxText').hidden=point?.id!=='lafoux';
    if ($('fouxText').hidden) $('fouxFrame').replaceChildren();
    $('areaLink').hidden=!station?.alpes04;
    if (station?.alpes04) {
      $('areaLink').href=station.bulletin;
      $('areaLink').textContent='Liaison Espace Lumière · Voir la station ↗';
    }
    if (!point) {holder.replaceChildren();return;}
    const url='pistes.html?station='+point.id;
    $('skiMap').href=url+'&v=64';
    const frame=document.createElement('iframe');
    frame.title='Plan 3D et ouvertures · '+point.name;
    frame.src=url+'&embed=1&v=64';
    counts.textContent='Recherche du dernier relevé…';
    holder.replaceChildren(frame);
  }
  function openStationBulletin() {
    if ($('fouxText').hidden || $('fouxFrame').childElementCount) return;
    const iframe=document.createElement('iframe');
    iframe.title='La Foux d’Allos · Prévisions et tendances';
    iframe.src=$('fouxSource').href;
    iframe.loading='eager';
    $('fouxFrame').append(iframe);
  }
  new IntersectionObserver(entries=>{
    if (entries.some(e=>e.isIntersecting)) openStationBulletin();
    else $('fouxFrame').replaceChildren();
  },{rootMargin:'200px'}).observe($('fouxText'));
  function previewFigures(snow) {
    counts.replaceChildren();
    for (const [title,pair] of [['Pistes ouvertes',snow?.runs],['Remontées',snow?.lifts]]) {
      if (!pair) continue;
      const span=document.createElement('span'), n=document.createElement('b');
      n.textContent=pair.join('/');
      span.append(n,' '+title.toLowerCase());counts.append(span);
    }
    const label=document.createElement('small');
    const older=!!snow&&dateKey.format(snow.time)!==dateKey.format(Date.now());
    label.classList.toggle('older',older);
    label.textContent=counts.childElementCount?(older?'Bilan précédent · ':'Relevé du ')+dayFmt.format(snow.time)+' à '+hourFormatter.format(snow.time):'Bilan de la station indisponible';
    counts.prepend(label);
  }
  const dayFmt = new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric', month:'short'});
  const synthesis = window.speechSynthesis;
  const cache = new Map(), pending = new Map();
  let active, refreshTimer, generation = 0, reading = null, audioText = '', displayedDay, checkedAt = 0;
  listen.hidden = !synthesis || !window.SpeechSynthesisUtterance;
  function stopReading() {
    if (reading) {
      reading = null;
      synthesis.cancel();
    }
    listen.setAttribute('aria-pressed','false');
  }
  listen.onclick = () => {
    if (reading) return stopReading();
    if (!audioText || displayedDay !== dateKey.format(Date.now())) return sync(active, true);
    const speech = new SpeechSynthesisUtterance(audioText);
    speech.lang = 'fr-FR';
    speech.rate = 0.97;
    speech.onend = speech.onerror = event => {
      if (reading !== speech) return;
      reading = null;
      listen.setAttribute('aria-pressed','false');
      if (event.type === 'error') {
        $('speechStatus').textContent = 'Lecture vocale indisponible sur cet appareil.';
        $('speechStatus').hidden = false;
      }
    };
    $('speechStatus').hidden = true;
    reading = speech;
    listen.setAttribute('aria-pressed','true');
    try { synthesis.speak(speech); } catch { speech.onerror({type:'error'}); }
  };

  function showSnow(feed, resort, failed = false) {
    const now = Date.now(), snow = chooseSnow(feed,resort,regional,now);
    previewFigures(snow);
    const status = $('snowStatus');
    $('snowFigures').hidden = !snow;
    $('snowSource').textContent = !snow?.official&&snow?.source ? snow.source+' · ' : '';
    const radar=snow?.source==='LiftRadar';
    $('skiCredit').textContent=snow?.official?snow.source:'skiradar.fr';
    $('skiCredit').href=snow?.official?(radar?'https://liftradar.eu/fr/resort/fr/pra-loup':resort.bulletin):'https://skiradar.fr/stations/'+resort.slug;
    $('liftCredits').hidden=active?.id!=='praloup';
    if (snow?.official) failed=false;
    status.classList.toggle('older', Boolean(failed || snow && dateKey.format(snow.time) !== dateKey.format(now)));
    if (!snow) {
      status.textContent = failed ? 'Bulletin indisponible. Consultez la station.' : 'Aucun relevé récent communiqué.';
      return;
    }
    const label = dateKey.format(snow.time) === dateKey.format(now) ? 'Relevé du jour' : 'Dernier relevé';
    status.textContent = (failed ? 'Actualisation impossible · ' : '') + label+' · '+dayFmt.format(snow.time)+' à '+hourFormatter.format(snow.time).replace(':',' h ');
    function count(id, values) {
      $(id).textContent = values ? String(values[0]) : '—';
      if (values) {
        const total = document.createElement('span');
        total.textContent = ' / '+values[1];
        $(id).append(total);
      }
    }
    count('runsCount', snow.runs);
    count('liftsCount', snow.lifts);
    $('runsByColor').replaceChildren(...snow.colors.map(([n,total],i) => {
      const row = document.createElement('li'), label = document.createElement('span');
      label.style.setProperty('--run', skiLevels[i][2]);
      label.textContent = skiLevels[i][1];
      row.append(label, n+' / '+total);
      return row;
    }));
    $('lowerDepth').textContent = snow.lower === null ? '—' : snow.lower+' cm';
    $('upperDepth').textContent = snow.upper === null ? '—' : snow.upper+' cm';
    const hasLast = Number.isFinite(snow.last) && dateKey.format(snow.last) <= dateKey.format(snow.time);
    $('lastSnow').hidden = !hasLast;
    $('lastSnow').textContent = hasLast ? 'Dernière chute de neige le '+dayFmt.format(snow.last) : '';
  }

  function showDay(data, point) {
    const forecast = data && skiDay(data, dateKey.format(Date.now()), wxText);
    const periods = $('skiPeriods');
    periods.hidden = !forecast;
    if (!forecast) {
      $('skiModel').textContent = 'Modèle AROME de Météo-France';
      $('skiSummary').textContent = 'Prévisions du jour indisponibles. Consultez Météo-France.';
      return;
    }
    const altitude = Number.isFinite(data.elevation) ? Math.round(data.elevation) : point.elevation;
    const location = point.name + (Number.isFinite(altitude) ? ' à '+altitude+' mètres' : '');
    $('skiModel').textContent = 'AROME de Météo-France · '+dayFmt.format(Date.now())+(Number.isFinite(altitude) ? ' · '+altitude.toLocaleString('fr-FR')+' m' : '');
    periods.replaceChildren(...forecast.periods.map(t => {
      const item = document.createElement('div'), temp = document.createElement('b'), sky = document.createElement('small');
      item.innerHTML = t.hour+' h'+wxIcon(t.code,t.day);
      temp.textContent = t.temp+'°';
      sky.textContent = t.sky;
      item.append(temp,sky);
      return item;
    }));
    $('skiSummary').textContent = forecast.summary;
    audioText = 'Météo Atlas. Prévisions du jour pour '+location+', selon le modèle Arome de Météo France. '+forecast.voice;
    listen.disabled = false;
  }

  // One regional report for all three resorts, a separate cache per point and elevation.
  async function get(url, force) {
    if (pending.has(url)) return pending.get(url);
    const saved = cache.get(url);
    if (!force && saved && Date.now()-saved.at < 15*60000 &&
        (url === skiFeed || saved.data.daily?.time?.[0] === dateKey.format(Date.now()))) return saved.data;
    const controller = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),16000);
    const job = fetch(url,{signal:controller.signal,credentials:'omit',cache:force?'no-cache':'default'})
      .then(response => {
        if (!response.ok) throw Error('HTTP '+response.status);
        return response.json();
      }).then(data => {
        if (url === skiFeed ? !Array.isArray(data?.stations) : !data?.daily?.time) throw Error('Invalid station data');
        cache.set(url,{at:Date.now(),data});
        return data;
      }).finally(()=>{clearTimeout(timeout);pending.delete(url)});
    pending.set(url,job);
    return job;
  }

  function sync(point, force = false) {
    const resort = skiResorts[point?.id];
    const day = dateKey.format(Date.now());
    const sameResort = active && point && active.id === point.id;
    const sameForecast = sameResort && active.elevation === point.elevation && displayedDay === day;
    if (!force && sameForecast) return;
    const token = ++generation;
    active = resort ? point : null;
    displayedDay = day;
    clearTimeout(refreshTimer);
    stopReading();
    overview.hidden = panel.hidden = jump.hidden = $('skiExplanation').hidden = !resort;
    $('localForecast').classList.toggle('with-ski', Boolean(resort));
    if (!sameResort) loadPreview(active);
    if (!resort) return;
    $('skiTitle').textContent = 'Neige · '+point.name;
    $('mapDetail').textContent = resort.mapDetail;
    $('skiPaper').href = resort.map;
    $('snowOfficial').href = resort.bulletin;
    $('liftCredits').hidden=point.id!=='praloup';
    $('skiCredit').textContent='skiradar.fr';
    $('skiCredit').href = 'https://skiradar.fr/stations/'+resort.slug;
    $('mfOfficial').href = 'https://meteofrance.com/meteo-montagne/'+resort.forecast;
    $('skiReload').setAttribute('aria-busy','true');
    checkedAt = Date.now();
    if (!sameResort) {
      $('snowFigures').hidden = true;
      $('snowStatus').classList.remove('older');
      $('snowSource').textContent = '';
      $('snowStatus').textContent = 'Chargement du bulletin neige…';
    }
    if (!sameForecast) {
      $('skiPeriods').hidden = true;
      $('skiModel').textContent = 'Modèle AROME de Météo-France';
      $('skiSummary').textContent = 'Chargement des prévisions du jour…';
    }
    $('speechStatus').hidden = true;
    audioText = '';
    listen.disabled = true;
    const snow = get(skiFeed,force).then(feed=>{
      if (generation === token) showSnow(feed,resort);
    }).catch(()=>{
      if (generation === token) showSnow(cache.get(skiFeed)?.data,resort,true);
    });
    const weather = get(skiWeatherURL(point),force).then(data=>{
      if (generation === token) showDay(data,point);
    }).catch(()=>{
      if (generation === token) showDay(null,point);
    });
    Promise.all([snow,weather]).then(()=>{
      if (generation !== token) return;
      $('skiReload').setAttribute('aria-busy','false');
      if (document.activeElement === panel && panel.getBoundingClientRect().top > 20)
        panel.scrollIntoView({block:'start',behavior:'instant'});
    });
    schedule();
  }
  function schedule() {
    clearTimeout(refreshTimer);
    if (active && !document.hidden) {
      const parts = hourFormatter.format(Date.now()).split(':').map(Number);
      const midnight = (1440-parts[0]*60-parts[1])*60000-new Date().getSeconds()*1000;
      refreshTimer = setTimeout(()=>sync(active,true),Math.max(1000,Math.min(15*60000-(Date.now()-checkedAt),midnight+1000)));
    }
  }
  $('skiReload').onclick = () => {
    $('planHolder').querySelector('iframe')?.contentWindow?.postMessage('refresh-openings',location.origin);
    sync(active,true);
  };
  for (const [btn,destination] of [[jump,overview],[$('toSnow'),panel],[$('toBulletin'),$('bulletinPanel')]]) {
    btn.onclick=()=>{
      if (btn.id==='toBulletin') openStationBulletin();
      destination.focus({preventScroll:true});
      destination.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    };
  }
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) { clearTimeout(refreshTimer);stopReading(); }
    else if (active && (displayedDay !== dateKey.format(Date.now()) || Date.now()-checkedAt >= 15*60000)) sync(active,true);
    else schedule();
  });
  window.addEventListener('pagehide',stopReading);
  return sync;
}
