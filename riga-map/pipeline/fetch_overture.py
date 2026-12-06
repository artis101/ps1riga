import sys, os, time
import pyarrow as pa, pyarrow.dataset as ds, pyarrow.fs as pafs, pyarrow.parquet as pq, pyarrow.compute as pc
out = sys.argv[1]
proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
fs = pafs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=proxy)
R = "overturemaps-us-west-2/release/2026-11-18.0"
W,S,E,N = 24.0660,56.9320,24.1175,56.9540   # same extent as build_map.py
themes = {"buildings":"theme=buildings/type=building","parts":"theme=buildings/type=building_part","roads":"theme=transportation/type=segment","water":"theme=base/type=water","land":"theme=base/type=land_use","landcover":"theme=base/type=land"}
for k in sys.argv[2:]:
    t=time.time()
    d = ds.dataset(f"{R}/{themes[k]}/", filesystem=fs, format="parquet")
    f = (pc.field("bbox","xmin")<E)&(pc.field("bbox","xmax")>W)&(pc.field("bbox","ymin")<N)&(pc.field("bbox","ymax")>S)
    tb = d.to_table(filter=f)
    pq.write_table(tb, f"{out}/{k}.parquet")
    print(k, tb.num_rows, round(time.time()-t), "s", flush=True)
