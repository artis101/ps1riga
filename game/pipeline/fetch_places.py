# Fetches Overture places in the map extent (used for tram stop names). Usage: python3 fetch_places.py <dir>
import sys
import os, pyarrow.dataset as ds, pyarrow.fs as pafs, pyarrow.parquet as pq, pyarrow.compute as pc
proxy = os.environ.get("HTTPS_PROXY") or os.environ.get("https_proxy")
fs = pafs.S3FileSystem(anonymous=True, region="us-west-2", proxy_options=proxy)
R = "overturemaps-us-west-2/release/2026-11-18.0"
W,S,E,N = 24.0660,56.9320,24.1175,56.9540   # same extent as build_map.py
d = ds.dataset(f"{R}/theme=places/type=place/", filesystem=fs, format="parquet")
f = (pc.field("bbox","xmin")<E)&(pc.field("bbox","xmax")>W)&(pc.field("bbox","ymin")<N)&(pc.field("bbox","ymax")>S)
tb = d.to_table(filter=f); pq.write_table(tb, f"{sys.argv[1]}/places.parquet"); print(tb.num_rows)
