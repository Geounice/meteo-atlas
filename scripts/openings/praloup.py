"""Lecture des informations publiques du widget de la régie de Pra Loup."""
from pathlib import Path
from shutil import which

SOURCE = "https://www.praloup.ski/fr/ouverture-pistes"


def read():
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        if Path(pw.webkit.executable_path).is_file():
            browser = pw.webkit.launch()
        else:
            browser = pw.chromium.launch(executable_path=which("google-chrome") or which("chromium"))
        try:
            page = browser.new_page(locale="fr-FR", timezone_id="Europe/Paris")
            page.goto(SOURCE, wait_until="commit", timeout=9000)
            page.wait_for_function("() => !!window.digiPoulpeConnector?.on", timeout=12000)
            # Même canal de diffusion que le composant widget-digisnow-ski-area.
            return page.evaluate("""() => new Promise(resolve => {
                setTimeout(()=>resolve([]),12000);
                window.digiPoulpeConnector.on('DigiSnow/praloup/assets/all', msg=>{
                    if (msg?.payloadString) resolve(Object.values(JSON.parse(msg.payloadString)));
                },()=>{});
            })""")
        finally:
            browser.close()
