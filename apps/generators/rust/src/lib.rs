//! Indexed lightweight plate generator. Coordinates are millimetres.
mod planner;
use std::cell::RefCell;
#[cfg(test)]
use std::collections::HashMap;
type Point = [f32; 3];
#[derive(Default)]
struct Mesh {
    vertices: Vec<Point>,
    faces: Vec<[u32; 3]>,
}
impl Mesh {
    fn push(&mut self, p: Point) -> u32 {
        self.vertices.push(p);
        self.vertices.len() as u32 - 1
    }
    fn quad(&mut self, a: u32, b: u32, c: u32, d: u32) {
        self.faces.extend([[a, b, c], [a, c, d]]);
    }
}
// Gridfinity shoe clearance at four heights. The two ramps locate the bin,
// leaving a 0.56 mm rim on each side at the top of the 42 mm pitch.
const SEAT: [(f32, f32); 4] = [(0., 1.04), (0.8, 1.84), (2.4, 1.84), (4., 3.44)];
const STEPS: u32 = 8;

fn template() -> Mesh {
    let mut mesh = Mesh::default();
    let n = 4 * (STEPS + 1);
    // Each corner arc is centred 17 mm from both centre lines.
    for (z, r) in SEAT {
        for (k, (x, y)) in [(38., 38.), (4., 38.), (4., 4.), (38., 4.)]
            .into_iter()
            .enumerate()
        {
            for j in 0..=STEPS {
                let theta = (k as f64 + j as f64 / STEPS as f64) * std::f64::consts::FRAC_PI_2;
                mesh.push([x + r * theta.cos() as f32, y + r * theta.sin() as f32, z]);
            }
        }
    }
    // Winding points into the open seat. Adjacent cells share their outer edges.
    for i in 0..3 * n {
        let j = i / n * n + (i + 1) % n;
        mesh.quad(i, i + n, j + n, j);
    }
    for (z, base) in [(0., 0), (4., 3 * n)] {
        let outer = mesh.vertices.len() as u32;
        for (x, y) in [(42., 42.), (0., 42.), (0., 0.), (42., 0.)] {
            mesh.push([x, y, z]);
        }
        let start = mesh.faces.len();
        for k in 0..4 {
            let corner = outer + k;
            let first = base + k * (STEPS + 1);
            for i in first..first + STEPS {
                mesh.faces.push([corner, i + 1, i]);
            }
            mesh.quad(
                corner,
                outer + (k + 1) % 4,
                base + (k + 1) % 4 * (STEPS + 1),
                first + STEPS,
            );
        }
        if base == 0 {
            for face in &mut mesh.faces[start..] {
                face.swap(1, 2);
            }
        }
    }
    mesh
}

fn axis(n: u32, lo: f32, hi: f32) -> Vec<f32> {
    let mut a = Vec::new();
    if lo > 0. {
        a.push(-lo);
    }
    a.extend((0..=n).map(|i| (i * 42) as f32));
    if hi > 0. {
        a.push(n as f32 * 42. + hi);
    }
    a
}
fn grid(nx: u32, ny: u32, pad: [f32; 4]) -> Mesh {
    let [north, east, south, west] = pad;
    let xs = axis(nx, west, east);
    let ys = axis(ny, south, north);
    let mut m = Mesh::default();
    for &y in &ys {
        for &x in &xs {
            for z in [0., 4.] {
                m.push([x, y, z]);
            }
        }
    }
    let tile = template();
    let mut map = Vec::with_capacity(tile.vertices.len());
    let row = 2 * xs.len() as u32;
    for (j, y) in ys.windows(2).enumerate() {
        for (i, x) in xs.windows(2).enumerate() {
            let a = j as u32 * row + i as u32 * 2;
            let [b, c, d] = [a + 2, a + 2 + row, a + row];
            if x[0] >= 0. && y[0] >= 0. && x[1] <= 42. * nx as f32 && y[1] <= 42. * ny as f32 {
                map.clear();
                for &[u, v, z] in &tile.vertices {
                    let id = if (u == 0. || u == 42.) && (v == 0. || v == 42.) {
                        a + 2 * (u == 42.) as u32 + row * (v == 42.) as u32 + (z == 4.) as u32
                    } else {
                        m.push([x[0] + u, y[0] + v, z])
                    };
                    map.push(id);
                }
                m.faces
                    .extend(tile.faces.iter().map(|f| f.map(|id| map[id as usize])));
            } else {
                m.quad(a, d, c, b);
                m.quad(a + 1, b + 1, c + 1, d + 1);
            }
            if j == 0 {
                m.quad(a, b, b + 1, a + 1);
            }
            if i + 2 == xs.len() {
                m.quad(b, c, c + 1, b + 1);
            }
            if j + 2 == ys.len() {
                m.quad(c, d, d + 1, c + 1);
            }
            if i == 0 {
                m.quad(d, a, a + 1, d + 1);
            }
        }
    }
    m
}

// The four rings meet with the same 16 facets per quadrant as the SCAD envelope.
// Split edges extend beyond the clip plane, leaving seams square.
#[no_mangle]
pub extern "C" fn envelope(x0: f32, y0: f32, x1: f32, y1: f32, r: f32, h: f32) {
    let mut m = Mesh::default();
    let levels = if h > 0. {
        vec![(h, 0.), (0., h), (0., 4. - h), (h, 4.)]
    } else {
        vec![(0., 0.), (0., 4.)]
    };
    let n = if r > 0. { 68 } else { 4 };
    for &(inset, z) in &levels {
        let radius = (r - inset).max(0.);
        for (k, (x, y, sx, sy)) in [
            (x1, y1, 1., 1.),
            (x0, y1, -1., 1.),
            (x0, y0, -1., -1.),
            (x1, y0, 1., -1.),
        ]
        .iter()
        .copied()
        .enumerate()
        {
            for i in 0..(n / 4) {
                let angle = (k * 16 + i as usize) as f64 * std::f64::consts::PI / 32.;
                m.push([
                    x - sx * (inset + radius) + radius * angle.cos() as f32,
                    y - sy * (inset + radius) + radius * angle.sin() as f32,
                    z,
                ]);
            }
        }
    }
    let last = (levels.len() as u32 - 1) * n;
    for i in 1..n - 1 {
        m.faces
            .extend([[0, i + 1, i], [last, last + i, last + i + 1]]);
    }
    for i in 0..last {
        let j = if (i + 1) % n == 0 { i + 1 - n } else { i + 1 };
        m.quad(i, j, j + n, i + n);
    }
    OUTPUT.with(|o| *o.borrow_mut() = m);
}

// The caller copies both buffers before requesting the next solid.
thread_local! {static OUTPUT:RefCell<Mesh>=RefCell::new(Mesh::default());}
#[no_mangle]
pub extern "C" fn plate(x: u32, y: u32, n: f32, e: f32, s: f32, w: f32) {
    assert!((1..=14).contains(&x) && (1..=14).contains(&y));
    OUTPUT.with(|o| *o.borrow_mut() = grid(x, y, [n, e, s, w]));
}
#[no_mangle]
pub extern "C" fn vertices() -> *const Point {
    OUTPUT.with(|o| o.borrow().vertices.as_ptr())
}
#[no_mangle]
pub extern "C" fn triangles() -> *const [u32; 3] {
    OUTPUT.with(|o| o.borrow().faces.as_ptr())
}
#[no_mangle]
pub extern "C" fn vertex_count() -> usize {
    OUTPUT.with(|o| o.borrow().vertices.len())
}
#[no_mangle]
pub extern "C" fn triangle_count() -> usize {
    OUTPUT.with(|o| o.borrow().faces.len())
}

#[test]
fn seating_clearance() {
    let mesh = template();
    for (layer, (z, width)) in [(0., 36.08), (0.8, 37.68), (2.4, 37.68), (4., 40.88)]
        .into_iter()
        .enumerate()
    {
        let arc = &mesh.vertices[layer * 36..(layer + 1) * 36];
        assert!(arc.iter().all(|p| p[2] == z));
        assert!((arc[0][0] - arc[18][0] - width).abs() < 0.0001);
    }
}

#[test]
fn shared_edges() {
    for mesh in [grid(1, 1, [0.; 4]), grid(3, 2, [3., 0., 5., 9.])] {
        let mut edges = HashMap::new();
        for [a, b, c] in mesh.faces {
            for (u, v) in [(a, b), (b, c), (c, a)] {
                assert_ne!(u, v);
                assert!(edges.insert((u, v), ()).is_none());
            }
        }
        for &(a, b) in edges.keys() {
            assert!(edges.contains_key(&(b, a)));
        }
    }
}
