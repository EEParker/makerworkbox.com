// Storehouse replacement bin. XY dimensions refer to the base before beveling.
w=34; d=48.9; h=46.25; wall=1.2; reinforcement=0.8; flare=3.23; cols=1; rows=1; ledge=11.4;
scoop=0; slope=45; centers=[0]; labelCols=1; labelRows=1;
label="adhesive"; pocketWidth=30.83; pocketDepth=9.4; recess=0.5; setback=3;
$fn=32;
eps=0.02;
function grow(z)=flare*min(1,z/(h-eps));
module ring(z,offset=0,bevel=0,section=undef) {
    sectionZ=is_undef(section)?z:section;
    r=4-offset-bevel;
    for(x=[-1,1],y=[-1,1])
        translate([x*(w+grow(sectionZ)-8)/2,y*(d+grow(sectionZ)-8)/2,z])
            cylinder(r=r,h=eps);
}
module outer() {
    hull() {
        ring(0,0,2);
        ring(2);
        ring(h-eps);
    }
    // Add a printable outward ramp and a straight land deep enough for the
    // label recess and its floor. Keep the ramp separate from the wall draft.
    land=ledge>0 ? max(1.6,recess+wall+0.1) : 1.6;
    if(reinforcement>0) hull() {
        ring(h-land-3);
        ring(h-land,-reinforcement,0,h);
        ring(h-eps,-reinforcement,0,h);
    }
}
module cavity() {
    // One continuous draft from the floor bevel to the open top.
    hull() {
        ring(wall,wall,1.35);
        ring(wall+1.35,wall);
        ring(h-eps,wall);
        ring(h+eps,wall,0,h);
    }
}
// Retention profiles follow the Cullenect sockets in Gridfinity Extended
// (vendor/bin.scad, label_cullenect_socket).
module label_cut() {
    radius=0.5;
    translate([-pocketWidth/2,(d+flare)/2+reinforcement-setback-pocketDepth,h-recess])
    difference() {
        hull() for(x=[radius,pocketWidth-radius],y=[radius,pocketDepth-radius])
            translate([x,y,0]) cylinder(r=radius,h=recess+eps);
        if(label=="v2")
            for(y=[-eps,pocketDepth-0.2])
                translate([-eps,y,0.2]) cube([pocketWidth+2*eps,0.2+eps,0.4]);
    }
}
// Each interior shelf projects toward the front from a length divider.
function divider(i)=(i/rows-0.5)*(d-wall);
function slotRear(i)=i==labelRows?(d+flare)/2+reinforcement-setback:divider(i)-wall/2-1;
module shelf(i) {
    front=slotRear(i)-pocketDepth-1;
    support=i==labelRows?ledge:pocketDepth+2;
    overlap=i==labelRows?wall+1:wall/2;
    // Rise from the supporting wall at the chosen angle above the print bed.
    rise=support*tan(slope);
    hull() {
        translate([-w,front,h-wall-recess]) cube([2*w,support+overlap,wall+1+recess]);
        translate([-w,front+support,h-wall-recess-rise]) cube([2*w,overlap,wall]);
    }
}
// Circular fillet tangent to the floor and drafted front wall. Extend
// just into both surfaces so the boolean leaves no coincident edges.
module finger_scoop(r) {
    t=flare/(2*(h-eps));
    zc=wall+r-eps;
    yc=-d/2+wall-zc*t+r*sqrt(1+t*t)-eps;
    angle=180+atan(t);
    arc=[for(i=[0:48]) let(a=angle+(270-angle)*i/48)
        [yc+r*cos(a),zc+r*sin(a)]];
    // Extrude the YZ cross section across the front row only.
    multmatrix([[0,0,1,-w],[1,0,0,0],[0,1,0,0],[0,0,0,1]])
        linear_extrude(height=2*w,convexity=4)
            polygon(concat([[-d,0],[-d,arc[0][1]]],arc,[[yc,0]]));
}
// Subtract only empty space so no divider shares coplanar outer faces.
difference() {
    outer();
    difference() {
        cavity();
        if(scoop>0) finger_scoop(scoop);
        if(cols>1) for(i=[1:cols-1])
            translate([(i/cols-0.5)*(w-wall)-wall/2,-d/2-flare,wall/2])
                cube([wall,d+2*flare,h-wall/2+1]);
        if(rows>1) for(i=[1:rows-1])
            translate([-w/2-flare,(i/rows-0.5)*(d-wall)-wall/2,wall/2])
                cube([w+2*flare,wall,h-wall/2+1]);
        // Leave a full wall thickness below the recessed label.
        if(ledge>0) for(i=[1:labelRows]) shelf(i);
    }
    if(ledge>0) for(i=[1:labelRows],j=[0:labelCols-1])
        translate([centers[j],slotRear(i)-slotRear(labelRows),0])
            label_cut();
}
