"""GEM-15 v1.1 re-seam, last step: run pyramid.py (zoom 16-13 packs + index) on the reseam_v11.py output, then mark the index as v1.1.
Usage: python3 pyramid_v11.py OUT    (OUT = reseam_v11.py output dir with 17/*.pak, z16/*.npz, z17.json)
pyramid.py does `from build import enc,pack,occ,OUT`; build.py needs the raw Irish LiDAR, so this registers a stand-in 'build' module that takes
enc/pack/occ from reseam_v11.py (same encoding) and OUT from the command line."""
import sys,os,types,json,runpy,multiprocessing
multiprocessing.set_start_method("fork",force=True)   # pyramid.py pools functions defined under runpy
OUTD=os.path.abspath(sys.argv[1]); here=os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0,here)
import reseam_v11 as r
sys.modules['build']=types.SimpleNamespace(enc=r.enc,pack=r.pack,occ=r.occ,OUT=OUTD)
os.chdir(OUTD); sys.argv=[os.path.join(here,'pyramid.py')]
runpy.run_path(os.path.join(here,'pyramid.py'),run_name='__main__')
p=os.path.join(OUTD,'index.json'); j=json.load(open(p))
j['gem']='v1.1'; j['note']=j['note']+'; seam with GEM-15 v1.1 (EGM2008) rebuilt by gb/ireland/lidar/reseam_v11.py (LiDAR pixels unchanged)'
json.dump(j,open(p,'w'),separators=(',',':')); print('index marked gem v1.1',flush=True)
