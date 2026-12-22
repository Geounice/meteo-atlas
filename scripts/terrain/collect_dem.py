"""Generate elevation rasters for Auron, Isola 2000, La Colmiane.

Python 3.10+ and numpy, pillow. Run "python3 collect_dem.py" in an empty directory.
GRIDS: z[ilat,ilon] in m, lat (south to north), lon (west to east) in WGS84
degrees. Each station covers about 25 x 25 km of terrain. No extrapolation.

Source: Copernicus GLO-30, AWS public COGs. https://registry.opendata.aws/copernicus-dem/
Licence: https://documentation.dataspace.copernicus.eu/APIs/SentinelHub/Data/DEM/resources/license/License-COPDEM-30.pdf
produced using Copernicus WorldDEM-30 © DLR e.V. 2010-2014 and © Airbus Defence and Space GmbH 2014-2018 provided under COPERNICUS by the European Union and ESA; all rights reserved.
The organisations in charge of the Copernicus programme by law or by delegation do not incur any liability for any use of the Copernicus WorldDEM-30.
"""
from pathlib import Path
from urllib.request import urlopen
from shutil import copyfileobj
import hashlib
from concurrent.futures import ThreadPoolExecutor

import numpy as np
from PIL import Image

# AWS object etags, checked at download time to detect truncated transfers.
TILES = {(44,6):'88a6c357cdcbd941fab90cd44b4866e1', (44,7):'6acb43b0a727ad3523188aabd426a157', (43,7):'56c2005c1f153d360ebada68a36a3538'}
CENTRES = {'auron':(44.2258982,6.9303741),'isola2000':(44.1895,7.149),'colmiane':(44.07099,7.22286),
           'lafoux':(44.301,6.565), 'praloup':(44.345,6.585)}
SIZE = 3600

def get_tile(key):
    y,x=key
    stem=f'Copernicus_DSM_COG_10_N{y:02d}_00_E{x:03d}_00_DEM'
    filename=Path(stem+'.tif')
    def complete(path):
        return path.exists() and hashlib.md5(path.read_bytes(),usedforsecurity=False).hexdigest()==TILES[key]
    if complete(filename):
        return filename
    for host in ['copernicus-dem-30m.s3.eu-central-1.amazonaws.com','copernicus-dem-30m.s3.amazonaws.com']:
        path=filename.with_suffix('.partial')
        try:
            with urlopen(f'https://{host}/{stem}/{filename.name}',timeout=60) as source, path.open('wb') as out:
                copyfileobj(source,out)
        except OSError as exc:
            print(stem,exc,flush=True)
            continue
        if complete(path):
            path.replace(filename)
            return filename
    raise RuntimeError(f'Download incomplete or object changed: {filename}')

def read_tile(key,filename):
    y,x=key
    with Image.open(filename) as im:
        if (im.size!=(SIZE,SIZE) or tuple(im.tag_v2[33922][3:5])!=(x,y+1)
            or not np.allclose(im.tag_v2[33550][:2],[1/SIZE]*2)):
            raise ValueError(f'Unexpected COG geometry: {filename}')
        return np.asarray(im,dtype=np.float32)

def clip_tiles(tiles,station,latitude,longitude):
    # Point grid: each tile includes its western and northern boundary only.
    ym=round(latitude*SIZE)
    xm=round(longitude*SIZE)
    yi=np.arange(ym-408,ym+409)
    xi=np.arange(xm-566,xm+567)
    lat,lon=yi/SIZE,xi/SIZE
    z=np.full((yi.size,xi.size),np.nan,dtype=np.float32)
    for (y,x),tile in tiles.items():
        iy=(y+1)*SIZE-yi
        ix=xi-x*SIZE
        rows,cols=(iy>=0)&(iy<SIZE),(ix>=0)&(ix<SIZE)
        if rows.any() and cols.any():
            z[np.ix_(rows,cols)]=tile[np.ix_(iy[rows],ix[cols])]
    if not np.all(np.isfinite(z)) or z.min()<0 or z.max()>3400:
        raise ValueError(f'Missing elevation samples around {station}')
    np.savez_compressed(station+'.npz',lat=lat,lon=lon,z=z)
    print(f'{station}: {z.shape} {z.min():.1f} to {z.max():.1f} m, centre {z[len(yi)//2,len(xi)//2]:.1f} m',flush=True)

if __name__=='__main__':
    with ThreadPoolExecutor(max_workers=3) as pool:
        files=list(pool.map(get_tile,TILES))
    tiles={k:read_tile(k,f) for k,f in zip(TILES,files)}
    for resort,centre in CENTRES.items():
        clip_tiles(tiles,resort,*centre)
