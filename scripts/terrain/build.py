"""Generate offline 3D terrain and cartographic shading from DEM, land cover and OSM."""
import json
from pathlib import Path
import sys
import numpy as np
from scipy import ndimage as ndi
import rasterio
from rasterio.features import rasterize
from rasterio.transform import from_bounds
from rasterio.windows import from_bounds as window_for
from PIL import Image

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'assets/ski'
# WGS84 origin, grid resolution, initial compass bearing.
AREAS = {'auron':(6.91,44.225,48,224), 'isola2000':(7.148,44.187,43,207),
         'colmiane':(7.2255,44.064,22,207), 'lafoux':(6.565,44.301,52,292),
         'praloup':(6.585,44.345,55,216)}
N = 401
SIZE = 2048
clip = lambda a: np.clip(a,0,1)


def generate(name):
    lon,lat,step,bearing = AREAS[name]
    dx = 111320 * np.cos(np.radians(lat))
    dy = 111120
    half = step * (N-1)/2
    west,south,east,north = lon-half/dx,lat-half/dy,lon+half/dx,lat+half/dy
    dem = np.load(name+'.npz')
    assert west >= min(dem['lon']) and east <= max(dem['lon'])
    assert south >= min(dem['lat']) and north <= max(dem['lat'])

    def project(res, pixel=0):
        edge = half - pixel/2
        y = (lat+np.linspace(edge,-edge,res)/dy-dem['lat'][0])*3600
        x = (lon+np.linspace(-edge,edge,res)/dx-dem['lon'][0])*3600
        return ndi.map_coordinates(dem['z'], np.meshgrid(y,x,indexing='ij'), order=3)
    mesh = project(N)
    assert np.isfinite(mesh).all() and mesh.min() > 0 and mesh.max() < 3500
    np.rint(mesh).astype('<u2').tofile(OUT/(name+'.bin'))
    px = 2*half/SIZE
    z = project(SIZE,px)
    with rasterio.open('cover.tif') as src:
        land = src.read(1,window=window_for(west,south,east,north,src.transform),out_shape=z.shape)
    # A south-eastern light and multi-scale curvature bring the snow ridges into relief.
    rng = np.random.default_rng(42)
    noise = rng.standard_normal(z.shape, dtype=np.float32)
    detail = noise*.44 + ndi.gaussian_filter(noise,1.3)*2 + ndi.gaussian_filter(noise,5)*4
    sy,sx = np.gradient(z,px)
    slope = np.hypot(sx,sy)
    diffuse = (.63-.63*sx-.46*sy)/np.sqrt(1+slope**2)
    curve = (z-ndi.gaussian_filter(z,56/px))/22 + (z-ndi.gaussian_filter(z,200/px))/110
    shade = np.zeros_like(z)
    for distance in (40,90,160,250,375,525,750,1000,1450,1900):
        other = ndi.shift(z,(-round(distance*.59/px),-round(distance*.81/px)),order=0,mode='nearest')
        shade = np.maximum(shade,(other-z)/distance)
    light = clip(diffuse*.86 + .21 + .21*curve - .28*clip((shade-.4)/.48) + detail*.025)
    woods = ndi.gaussian_filter((land==10).astype('f'),.7)
    woods = clip(woods*.91+detail*.08)
    rock = clip((slope-.52+.14*detail)*2.1) * (.44+.4*(land==60))
    masks = [(woods, [23,65,84], [134,177,170]), (rock,[53,74,101],[174,174,175]),
             (land==80,[21,111,150],[75,186,212]),(land==50,[82,104,144],[205,179,156])]
    rgb = np.empty(z.shape+(3,),dtype='f')
    contours = clip(1-np.abs((z+50)%100-50)/np.maximum(slope*px*.82,1))
    for k in range(3):
        value = [104,148,192][k]+light*[168,122,73][k]
        for mask,lo,hi in masks:
            value = value*(1-mask) + (lo[k]+(hi[k]-lo[k])*light)*mask
        rgb[:,:,k] = value - contours*12 + (detail*12+noise*5)*woods
    # Draw transport and buildings only where present in the geographic extract.
    points = []
    geo = json.loads(Path(name+'-context.geojson').read_text())['features']
    tf = from_bounds(west,south,east,north,SIZE,SIZE)
    for kind,color,mix in [('road',[252,246,211],.78), ('building',[90,87,104],.95)]:
        shapes = []
        for f in geo:
            prop = f['properties']
            if prop['kind'] != kind: continue
            if kind=='road' and prop['type'] in ('track','path','footway','steps','bridleway'): continue
            shapes.append(f['geometry'])
        if shapes:
            mask = rasterize(shapes,out_shape=z.shape,transform=tf,all_touched=True).astype('f')*mix
            rgb += (color-rgb) * mask[:,:,None]
    for f in geo:
        p = f['properties']
        if p['kind'] in ('peak','village') and p.get('name'):
            x,y = f['geometry']['coordinates'][:2]
            if west<x<east and south<y<north:
                points.append([round(x,6),round(y,6),p['name'],p['kind'],p.get('ele')])
    # WebP is the color layer only. Elevations and vector geometry remain separate.
    Image.fromarray(rgb.clip(0,255).astype('uint8')).save(OUT/(name+'.webp'),quality=83,method=5)
    routes = json.loads(Path(name+'.geojson').read_text())
    routes['terrain'] = dict(n=N,step=step,lat=lat,lon=lon,dx=round(dx,4),dy=dy,bearing=bearing)
    routes['places'] = points
    routes['cameras'] = json.loads(Path('cameras.json').read_text())[name]
    (OUT/(name+'.json')).write_text(json.dumps(routes,ensure_ascii=False,separators=(',',':'))+'\n')
    print(name,len(points),mesh.min(),mesh.max(),len(routes['features']),flush=True)


if __name__ == '__main__':
    OUT.mkdir(exist_ok=True,parents=True)
    for station in sys.argv[1:] or AREAS:
        generate(station)
