"""Geometry helpers for the people's pieces: meshes as (coords, triangles) numpy pairs."""
from __future__ import annotations

import numpy as np
from mathutils import Vector
from mathutils.bvhtree import BVHTree


class Mesh:
    """Coordinates, triangles and a per-vertex colour (linear), merged as pieces are added."""

    def __init__(self) -> None:
        self.coords: list[np.ndarray] = []
        self.tris: list[np.ndarray] = []
        self.colours: list[np.ndarray] = []
        self.n = 0

    def add(self, coords: np.ndarray, tris: np.ndarray, colour) -> "Mesh":
        coords = np.asarray(coords, dtype=float).reshape(-1, 3)
        col = np.asarray(colour, dtype=float)
        if col.ndim == 1:
            col = np.tile(col, (len(coords), 1))
        self.coords.append(coords)
        self.tris.append(np.asarray(tris, dtype=np.int64).reshape(-1, 3) + self.n)
        self.colours.append(col)
        self.n += len(coords)
        return self

    def extend(self, other: "Mesh") -> "Mesh":
        if other.n:
            c, t, k = other.arrays()
            self.add(c, t, k)
        return self

    def arrays(self) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        if not self.n:
            return np.zeros((0, 3)), np.zeros((0, 3), dtype=np.int64), np.zeros((0, 3))
        return np.concatenate(self.coords), np.concatenate(self.tris), np.concatenate(self.colours)

    @property
    def empty(self) -> bool:
        return self.n == 0


def grid_tris(rows: int, cols: int, wrap: bool = False) -> np.ndarray:
    """Triangles of a rows x cols vertex grid (columns wrapping round if `wrap`)."""
    t = []
    cmax = cols if wrap else cols - 1
    for r in range(rows - 1):
        for c in range(cmax):
            a = r * cols + c
            b = r * cols + (c + 1) % cols
            d = (r + 1) * cols + c
            e = (r + 1) * cols + (c + 1) % cols
            t.append((a, d, b))
            t.append((b, d, e))
    return np.array(t, dtype=np.int64).reshape(-1, 3)


def frames(path: np.ndarray, up_hint: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    """Tangent, normal and binormal along a polyline (parallel transport)."""
    n = len(path)
    t = np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-12
    nor = np.zeros_like(path)
    hint = up_hint if up_hint is not None else np.array([0.0, 1.0, 0.0])
    v = np.cross(t[0], hint)
    if np.linalg.norm(v) < 1e-6:
        v = np.cross(t[0], np.array([1.0, 0, 0]))
    v = np.cross(v, t[0])
    nor[0] = v / np.linalg.norm(v)
    for i in range(1, n):
        v = nor[i - 1] - t[i] * np.dot(nor[i - 1], t[i])
        ln = np.linalg.norm(v)
        nor[i] = v / ln if ln > 1e-9 else nor[i - 1]
    bi = np.cross(t, nor)
    return t, nor, bi


def tube(path: np.ndarray, radius, sides: int = 8, caps: bool = True, flat: float = 1.0,
         up_hint: np.ndarray | None = None, twist: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    """A tube along a polyline; `radius` a number or one per point; `flat` squashes it (ribbon)."""
    path = np.asarray(path, dtype=float)
    n = len(path)
    r = np.broadcast_to(np.asarray(radius, dtype=float), (n,))
    t, nor, bi = frames(path, up_hint)
    ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
    coords = []
    for i in range(n):
        a = ang + twist * i / max(n - 1, 1)
        ring = path[i] + r[i] * (np.cos(a)[:, None] * nor[i] + flat * np.sin(a)[:, None] * bi[i])
        coords.append(ring)
    coords = np.concatenate(coords)
    tris = grid_tris(n, sides, wrap=True)
    if caps:
        extra = []
        c0 = len(coords)
        coords = np.vstack([coords, path[0], path[-1]])
        for k in range(sides):
            extra.append((c0, (k + 1) % sides, k))
            last = (n - 1) * sides
            extra.append((c0 + 1, last + k, last + (k + 1) % sides))
        tris = np.vstack([tris, np.array(extra)])
    return coords, tris


def sphere(centre, radius, rows: int = 10, cols: int = 16, scale=(1, 1, 1)) -> tuple[np.ndarray, np.ndarray]:
    phi = np.linspace(0, np.pi, rows)
    th = np.linspace(0, 2 * np.pi, cols, endpoint=False)
    P, T = np.meshgrid(phi, th, indexing="ij")
    c = np.stack([np.sin(P) * np.cos(T), np.cos(P), np.sin(P) * np.sin(T)], -1).reshape(-1, 3)
    c = c * np.asarray(scale) * radius + np.asarray(centre)
    return c, grid_tris(rows, cols, wrap=True)


def torus(centre, axis, R: float, r: float, seg: int = 24, sides: int = 8, arc: float = 2 * np.pi,
          start: np.ndarray | None = None) -> tuple[np.ndarray, np.ndarray]:
    axis = np.asarray(axis, float)
    axis /= np.linalg.norm(axis)
    u = start if start is not None else np.cross(axis, [0, 1.0, 0] if abs(axis[1]) < 0.9 else [1.0, 0, 0])
    u = u - axis * np.dot(u, axis)
    u /= np.linalg.norm(u)
    v = np.cross(axis, u)
    full = arc >= 2 * np.pi - 1e-6
    a = np.linspace(0, arc, seg, endpoint=not full)
    path = np.asarray(centre) + R * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v)
    if full:
        coords = []
        t = -np.sin(a)[:, None] * u + np.cos(a)[:, None] * v
        ang = np.linspace(0, 2 * np.pi, sides, endpoint=False)
        for i in range(seg):
            nrm = (path[i] - np.asarray(centre)) / R
            coords.append(path[i] + r * (np.cos(ang)[:, None] * nrm + np.sin(ang)[:, None] * axis))
        coords = np.concatenate(coords)
        tris = []
        for i in range(seg):
            for k in range(sides):
                a0 = i * sides + k
                a1 = i * sides + (k + 1) % sides
                b0 = ((i + 1) % seg) * sides + k
                b1 = ((i + 1) % seg) * sides + (k + 1) % sides
                tris += [(a0, b0, a1), (a1, b0, b1)]
        return coords, np.array(tris)
    return tube(path, r, sides, caps=True, up_hint=axis)


def box(centre, size, axes=None) -> tuple[np.ndarray, np.ndarray]:
    sx, sy, sz = np.asarray(size) / 2
    c = np.array([[x, y, z] for x in (-sx, sx) for y in (-sy, sy) for z in (-sz, sz)])
    if axes is not None:
        c = c @ np.asarray(axes)
    c = c + np.asarray(centre)
    t = [(0, 1, 3), (0, 3, 2), (4, 6, 7), (4, 7, 5), (0, 4, 5), (0, 5, 1), (2, 3, 7), (2, 7, 6), (0, 2, 6), (0, 6, 4), (1, 5, 7), (1, 7, 3)]
    return c, np.array(t)


def disc(centre, normal, radius: float, seg: int = 10) -> tuple[np.ndarray, np.ndarray]:
    normal = np.asarray(normal, float)
    normal /= np.linalg.norm(normal)
    u = np.cross(normal, [0, 1.0, 0] if abs(normal[1]) < 0.9 else [1.0, 0, 0])
    u /= np.linalg.norm(u)
    v = np.cross(normal, u)
    a = np.linspace(0, 2 * np.pi, seg, endpoint=False)
    ring = np.asarray(centre) + radius * (np.cos(a)[:, None] * u + np.sin(a)[:, None] * v)
    coords = np.vstack([np.asarray(centre), ring])
    tris = [(0, 1 + k, 1 + (k + 1) % seg) for k in range(seg)]
    return coords, np.array(tris)


def strand(path: np.ndarray, width0: float, width1: float, normal_hint: np.ndarray) -> tuple[np.ndarray, np.ndarray]:
    """A flat tapering card along a path (two vertices across), facing `normal_hint`."""
    path = np.asarray(path, float)
    n = len(path)
    t = np.gradient(path, axis=0)
    t /= np.linalg.norm(t, axis=1, keepdims=True) + 1e-12
    side = np.cross(t, normal_hint)
    side /= np.linalg.norm(side, axis=1, keepdims=True) + 1e-12
    w = np.linspace(width0, width1, n)[:, None] / 2
    coords = np.empty((2 * n, 3))
    coords[0::2] = path - side * w
    coords[1::2] = path + side * w
    return coords, grid_tris(n, 2)


class Surface:
    """A mesh to project onto and find the nearest point of (BVH)."""

    def __init__(self, coords: np.ndarray, tris: np.ndarray) -> None:
        self.coords = coords
        self.tris = tris
        self.tree = BVHTree.FromPolygons([tuple(map(float, v)) for v in coords], [tuple(map(int, t)) for t in tris], epsilon=0.0)

    def cast(self, origin, direction, reach: float = 1.0):
        loc, nrm, idx, dist = self.tree.ray_cast(Vector(origin), Vector(direction), reach)
        if loc is None:
            return None
        return np.array(loc), np.array(nrm), idx

    def nearest(self, p):
        loc, nrm, idx, dist = self.tree.find_nearest(Vector(p))
        if loc is None:
            return None
        return np.array(loc), np.array(nrm), idx, dist


def project_front(surface: Surface, xy: np.ndarray, z_front: float = 0.5, lift: float = 0.0) -> tuple[np.ndarray, np.ndarray]:
    """Projects (x, y) points onto a surface along -z from in front: points and normals."""
    pts = []
    nrms = []
    for x, y in xy:
        hit = surface.cast((x, y, z_front), (0, 0, -1.0), 2.0)
        if hit is None:
            pts.append((x, y, 0.0))
            nrms.append((0, 0, 1.0))
        else:
            p, n, _ = hit
            if n[2] < 0:
                n = -n
            pts.append(p + n * lift)
            nrms.append(n)
    return np.array(pts), np.array(nrms)


def smoothstep(e0: float, e1: float, x):
    t = np.clip((np.asarray(x) - e0) / (e1 - e0), 0, 1)
    return t * t * (3 - 2 * t)


def subdivide_smooth(coords: np.ndarray, tris: np.ndarray, rounds: int = 1) -> tuple[np.ndarray, np.ndarray]:
    """Loop-style midpoint subdivision with Laplacian smoothing (for small accessory meshes)."""
    for _ in range(rounds):
        edges: dict[tuple[int, int], int] = {}
        new = list(coords)
        out = []
        def mid(a: int, b: int) -> int:
            k = (a, b) if a < b else (b, a)
            if k not in edges:
                edges[k] = len(new)
                new.append((coords[a] + coords[b]) / 2)
            return edges[k]
        for a, b, c in tris:
            ab, bc, ca = mid(a, b), mid(b, c), mid(c, a)
            out += [(a, ab, ca), (b, bc, ab), (c, ca, bc), (ab, bc, ca)]
        coords = np.array(new)
        tris = np.array(out)
    return coords, tris


class ShellGrid:
    """
    A fine grid laid over a head's surface by casting rays in towards a vertical axis: for each
    (angle round the head, height), the point of the surface the ray meets, its normal and which
    triangle it is in. Shells (beards, hair) are made by keeping the cells a mask covers and
    lifting the points off the surface, so their edges follow the mask finely, not the mesh.
    """

    def __init__(self, surf: Surface, axis_z: float, theta: tuple[float, float], ys: tuple[float, float],
                 step: float = 0.0015, radius: float = 0.12, aim=None) -> None:
        r_mid = 0.075
        n_t = int((theta[1] - theta[0]) * r_mid / step) + 1
        n_y = int((ys[1] - ys[0]) / step) + 1
        self.thetas = np.linspace(theta[0], theta[1], n_t)
        self.ys = np.linspace(ys[0], ys[1], n_y)
        self.rows, self.cols = n_y, n_t
        pts = np.zeros((n_y, n_t, 3))
        nrm = np.zeros((n_y, n_t, 3))
        tri = -np.ones((n_y, n_t), dtype=np.int64)
        for i, y in enumerate(self.ys):
            for j, th in enumerate(self.thetas):
                o = np.array([radius * np.sin(th), y, axis_z + radius * np.cos(th)])
                target = np.array([0.0, y, axis_z]) if aim is None else aim(y, th)
                d = target - o
                d /= np.linalg.norm(d)
                hit = surf.cast(o, d, radius * 2)
                if hit is None:
                    continue
                p, n, idx = hit
                if np.dot(n, d) > 0:
                    n = -n
                pts[i, j], nrm[i, j], tri[i, j] = p, n, idx
        self.points = pts.reshape(-1, 3)
        self.normals = nrm.reshape(-1, 3)
        self.tri = tri.reshape(-1)
        self.valid = self.tri >= 0

    def sample(self, values: np.ndarray, coords: np.ndarray, tris: np.ndarray) -> np.ndarray:
        """A per-vertex field of the surface's mesh, at the grid's points (barycentric)."""
        out = np.zeros(len(self.points))
        ok = self.valid
        t = tris[self.tri[ok]]
        a, b, c = coords[t[:, 0]], coords[t[:, 1]], coords[t[:, 2]]
        p = self.points[ok]
        v0, v1, v2 = b - a, c - a, p - a
        d00 = (v0 * v0).sum(1)
        d01 = (v0 * v1).sum(1)
        d11 = (v1 * v1).sum(1)
        d20 = (v2 * v0).sum(1)
        d21 = (v2 * v1).sum(1)
        den = d00 * d11 - d01 * d01
        den[den == 0] = 1
        v = (d11 * d20 - d01 * d21) / den
        w = (d00 * d21 - d01 * d20) / den
        u = 1 - v - w
        out[ok] = u * values[t[:, 0]] + v * values[t[:, 1]] + w * values[t[:, 2]]
        return out

    def shell(self, keep: np.ndarray, lift: np.ndarray, max_span: float = 0.0045,
              field: np.ndarray | None = None, level: float = 0.5) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
        """
        The kept cells as a mesh lifted off the surface: coords, triangles, and grid index per
        vertex. Given the `field` that `keep` thresholds (at `level`), the cells along the edge are
        kept too, with their outside corners pulled in to where the field crosses the level, so the
        edge follows the field smoothly rather than in steps.
        """
        tris = grid_tris(self.rows, self.cols)
        k = keep & self.valid
        if field is None:
            good = k[tris].all(axis=1)
        else:
            good = k[tris].any(axis=1) & self.valid[tris].all(axis=1)
        tris = tris[good]
        # Drop cells stretched across a gap (a ray that slipped past an edge).
        p = self.points
        span = np.max(np.linalg.norm(p[tris] - p[np.roll(tris, 1, axis=1)], axis=2), axis=1)
        nn = self.normals
        agree = np.minimum.reduce([(nn[tris[:, 0]] * nn[tris[:, 1]]).sum(1), (nn[tris[:, 1]] * nn[tris[:, 2]]).sum(1), (nn[tris[:, 0]] * nn[tris[:, 2]]).sum(1)])
        tris = tris[(span < max_span) & (agree > 0.6)]
        used = np.unique(tris)
        remap = -np.ones(len(p), dtype=np.int64)
        remap[used] = np.arange(len(used))
        coords = p[used] + self.normals[used] * lift[used, None]
        if field is not None:
            # Pull each outside corner towards its inside neighbours, to the crossing.
            acc = np.zeros((len(used), 3))
            cnt = np.zeros(len(used))
            for a, b in ((0, 1), (1, 2), (2, 0), (1, 0), (2, 1), (0, 2)):
                va, vb = tris[:, a], tris[:, b]
                sel = ~k[va] & k[vb]
                va, vb = va[sel], vb[sel]
                fa, fb = field[va], field[vb]
                t = np.clip((level - fa) / np.where(np.abs(fb - fa) < 1e-9, 1e-9, fb - fa), 0, 1)
                q = (p[va] + self.normals[va] * lift[va, None]) * (1 - t[:, None]) + (p[vb] + self.normals[vb] * lift[vb, None]) * t[:, None]
                np.add.at(acc, remap[va], q)
                np.add.at(cnt, remap[va], 1)
            moved = cnt > 0
            coords[moved] = acc[moved] / cnt[moved, None]
        return coords, remap[tris], used


def smooth_grid_normals(grid: ShellGrid, normals: np.ndarray, coords: np.ndarray, tris: np.ndarray) -> None:
    """Replaces the grid's (faceted) hit normals with the mesh's smooth normals, interpolated."""
    n = np.stack([grid.sample(normals[:, k], coords, tris) for k in range(3)], axis=1)
    ln = np.linalg.norm(n, axis=1, keepdims=True)
    ok = (ln[:, 0] > 1e-6) & grid.valid
    grid.normals[ok] = n[ok] / ln[ok]
