import bpy, sys, json, math
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.gltf(filepath=sys.argv[-1])
out={}
for col in ("blue","green","red","yellow"):
    pts=[]
    for o in bpy.data.objects:
        if o.type!='MESH': continue
        me=o.data; mw=o.matrix_world; nm=mw.to_3x3()
        for p in me.polygons:
            if not me.materials or me.materials[p.material_index].name!=f"custom_lp_slide_{col}": continue
            n=(nm@p.normal).normalized()
            if n.z>0.5:
                c=mw@p.center
                pts.append((c.x,c.y,c.z,p.area))
    out[col]=pts
json.dump(out,open('/tmp/cbx/wp_floor.json','w'))
print({k:len(v) for k,v in out.items()})
