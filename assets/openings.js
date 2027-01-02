// Ne jamais transformer un total ou une absence de données en état individuel.
export const styles={
  opened:{label:'Ouvert',color:'#008348',mark:'✓'},
  closed:{label:'Fermé',color:'#d1203e',mark:'×'},
  scheduled:{label:'Ouverture prévue',color:'#007d5d',mark:'✓',dotted:true},
  planned_closed:{label:'Fermeture prévue',color:'#cb1737',mark:'×',dotted:true},
  partial:{label:'Partiel prévu',color:'#7638bb',mark:'½',dotted:true},
  delayed:{label:'Retard',color:'#aa5500',mark:'!'},
  on_hold:{label:'Arrêt',color:'#aa5500',mark:'!'},
  unknown:{label:'Non renseigné',color:'#617285',mark:'?'}
};
const calendar=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Paris',day:'2-digit',month:'2-digit',year:'numeric'});
const short=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',day:'numeric',month:'short'});
const clock=new Intl.DateTimeFormat('fr-FR',{timeZone:'Europe/Paris',hour:'2-digit',minute:'2-digit'});

export function decodeReport(data,id,ids,now=Date.now()) {
  const values=new Map();
  const empty={values,caption:'Détail par piste indisponible'};
  if (data?.station!==id||!data.byId||typeof data.byId!=='object'||Array.isArray(data.byId)) return empty;
  const today=calendar.format(now);
  const stamp=typeof data.bulletinAt==='string'&&/(?:Z|[+-]\d\d:\d\d)$/.test(data.bulletinAt)
    ?Date.parse(data.bulletinAt):NaN;
  const radar=id==='praloup'&&data.source==='LiftRadar';
  const age=radar?7200000:900000;
  const dated=Number.isFinite(stamp)&&stamp<=now;
  const current=dated&&now-stamp<age&&calendar.format(stamp)===today&&
    (!radar||clock.format(stamp)>='09:40'&&clock.format(now)<'15:30');
  let expiry=Infinity;
  function read(item,forecast) {
    if (!Number.isSafeInteger(item?.until)||item.until<=now||item.until-now>26*3600000) return null;
    if (forecast ? !['scheduled','planned_closed'].includes(item.state) :
        !['opened','closed','delayed','on_hold','scheduled'].includes(item.state)) return null;
    if (item.section&&(id!=='colmiane'||!['haut','bas'].includes(item.section)||item.state!=='scheduled')) return null;
    const state=item.section?'partial':item.state;
    const label=item.section?'Ouverture prévue · '+item.section+' uniquement':styles[state].label;
    expiry=Math.min(expiry,item.until);
    return {...styles[state],state,label};
  }
  function collect(sheet,forecast) {
    for (const [key,item] of Object.entries(sheet.byId)) {
      if (!ids.has(key)) continue;
      const value=read(item,forecast);
      if (value) values.set(key,value);
    }
  }
  if (current&&['isola2000','lafoux','praloup'].includes(id)) {
    collect(data,false);
    // LiftRadar ne renseigne aucune liaison. Celle-ci vient uniquement du bulletin de la station.
    const link=!radar&&['lafoux','praloup'].includes(id)?read(data.link,false):null;
    if (values.size||link) {
      const caption='Relevé du '+short.format(stamp)+' à '+clock.format(stamp)+(radar?' · LiftRadar':'');
      return {values,link,caption,forecast:false,expiry:Math.min(expiry,stamp+age)};
    }
  }
  // Aucun mélange. Même un relevé récent peut ne plus avoir de tracé valable.
  const sheet=id==='isola2000'?data.forecast:['auron','colmiane'].includes(id)?data:null;
  if (sheet?.station===id&&sheet.forecastDate===today&&sheet.byId&&
      typeof sheet.byId==='object'&&!Array.isArray(sheet.byId)&&
      (id==='auron'||clock.format(now)<'17:00')) {
    collect(sheet,true);
    if (values.size) return {values,caption:'Prévisions du '+short.format(now),forecast:true,expiry};
  }
  if (dated&&!current) empty.caption='Relevé périmé du '+short.format(stamp)+' à '+clock.format(stamp);
  else if (sheet?.station===id&&/^\d{4}-\d\d-\d\d$/.test(sheet.forecastDate)&&sheet.forecastDate<today) {
    const date=Date.parse(sheet.forecastDate+'T12:00Z');
    if (Number.isFinite(date)) empty.caption='Prévisions périmées du '+short.format(date);
  }
  return empty;
}

export function watchOpenings(id,ids,show) {
  let data,stopped=false,pending,refresh,expiry;
  function paint() {
    clearTimeout(expiry);
    const now=Date.now();
    const report=decodeReport(data,id,ids,now);
    if (data?.station===id&&['lafoux','praloup'].includes(id)) report.neige=data.neige;
    show(report);
    if (report.expiry) expiry=setTimeout(paint,Math.min(report.expiry-now+50,60000));
  }
  async function load() {
    clearTimeout(refresh);
    if (document.hidden||pending||stopped) return;
    const ctrl=pending=new AbortController();
    const timeout=setTimeout(()=>ctrl.abort(),16000);
    try {
      const url='https://raw.githubusercontent.com/Geounice/meteo-atlas/ski-reports/'+id+'.json';
      const r=await fetch(url,{cache:'no-cache',credentials:'omit',signal:ctrl.signal});
      if (r.ok) {
        const next=await r.json();
        if (next?.station===id&&next.byId&&typeof next.byId==='object'&&!Array.isArray(next.byId)) data=next;
      }
    } catch { /* Le dernier relevé reste soumis à sa propre échéance. */ }
    finally {clearTimeout(timeout);pending=null;}
    if (stopped) return;
    paint();
    refresh=setTimeout(load,['isola2000','lafoux','praloup'].includes(id)?300000:900000);
  }
  function resume() {if (!document.hidden) {paint();load();}}
  window.addEventListener('refresh-openings',load);
  document.addEventListener('visibilitychange',resume);
  load();
  return ()=>{stopped=true;clearTimeout(refresh);clearTimeout(expiry);pending?.abort();window.removeEventListener('refresh-openings',load);document.removeEventListener('visibilitychange',resume);};
}
