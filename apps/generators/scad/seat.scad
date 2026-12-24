// Workshop 4 mm seat. The stations match rust/src/lib.rs, in millimetres.
module workshop_seat() {
    stations = [[-0.01,1.03],[0.8,1.84],[2.4,1.84],[4.01,3.45]];
    segments = 8;
    n = 4*(segments+1);
    points = [for (s=stations, k=[0:3], j=[0:segments])
        let(a=90*(k+j/segments), c=[[38,38],[4,38],[4,4],[38,4]][k])
        [c.x+s.y*cos(a),c.y+s.y*sin(a),s.x]];
    faces = concat([[for (i=[0:n-1]) i]],
        [for (k=[0:2],i=[0:n-1])
            let(a=k*n+i,b=k*n+(i+1)%n) [a,a+n,b+n,b]],
        [[for (i=[n-1:-1:0]) 3*n+i]]);
    difference() {
        cube([42,42,4]);
        polyhedron(points,faces,convexity=4);
    }
}
