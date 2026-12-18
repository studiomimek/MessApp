import sys, rhino3dm as r3
m = r3.File3dm.Read(sys.argv[1])
layers = {i: m.Layers[i].FullPath for i in range(len(m.Layers))}
from collections import Counter
cnt = Counter()
for o in m.Objects:
    g = o.Geometry; a = o.Attributes
    cnt[(layers[a.LayerIndex], type(g).__name__)] += 1
    if isinstance(g, r3.Mesh):
        us = {k: a.GetUserString(k) for k in ['volumen_m3', 'geschlossen', 'typ', 'name']}
        print('MESH', layers[a.LayerIndex], a.Name, 'V', len(g.Vertices), 'F', len(g.Faces), 'closed', g.IsClosed, us)
for k, v in sorted(cnt.items()): print(k, v)
