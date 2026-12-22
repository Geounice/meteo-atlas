"""Contrôle ponctuel des informations publiques des widgets de Pra Loup."""
import json
from playwright.sync_api import sync_playwright

def read(page):
    page.goto('https://www.praloup.ski/fr/ouverture-pistes',wait_until='commit',timeout=9000)
    page.wait_for_function("() => !!window.digiPoulpeConnector?.on",timeout=12000)
    return page.evaluate("""() => new Promise(resolve => {
        const rows={};
        const fields=['assets/all','snow/latest','config/station/all','stats/domains/all'];
        const result=()=>resolve(JSON.parse(JSON.stringify(rows)));
        setTimeout(result,12000);
        for (const field of fields) window.digiPoulpeConnector.on('DigiSnow/praloup/'+field,msg=>{
            if (!msg?.payloadString) return;
            const data=JSON.parse(msg.payloadString);
            rows[field]=field==='config/station/all'?data.openingStatus:data;
            if (Object.keys(rows).length===fields.length) result();
        },()=>{});
    })""")

def log(*fields):
    print("Station 04",json.dumps(fields,ensure_ascii=False)[:380],flush=True)

def values(obj):
    if isinstance(obj,dict): return obj.values()
    return obj if isinstance(obj,list) else []

def report(rows):
    for status in values(rows.get('config/station/all')):
        log('État',status.get('codeAPI'),status.get('name',{}).get('fr'))
    for zone in values(rows.get('assets/all')):
        log('Secteur',zone.get('name'),zone.get('lastUpdated'))
        for typ in ['slopes','lifts','links']:
            for row in values(zone.get(typ)):
                log(typ,*[row.get(k) for k in ['name','type','difficulty','openingStatus','openingHours','lastUpdated']])
    for zone in values(rows.get('snow/latest')):
        log('Neige',{k:v for k,v in zone.items() if k in ('date','where','height','snowHeight','snow_depth','snow','total','depth','snow_height','height_cm','last_fall','total_depth','fresh_depth')})
    for domain in values(rows.get('stats/domains/all')):
        log('Domaine',domain.get('name'),domain.get('lastUpdated'))
        for typ,row in domain.get('assetTypeCategories',{}).items():
            log(typ,row.get('nbOpen'),row.get('nbTotal'),row.get('nbTotalSeason'))
    if not rows: log('Aucune donnée reçue')

if __name__=='__main__':
    try:
        with sync_playwright() as pw:
            browser=pw.webkit.launch()
            p=browser.new_page(locale='fr-FR',timezone_id='Europe/Paris')
            data=read(p)
            browser.close()
        report(data)
    except Exception as e:
        log('Lecture indisponible',type(e).__name__)
