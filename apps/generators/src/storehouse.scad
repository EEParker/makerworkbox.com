// Storehouse replacement bin. XY dimensions refer to the base before beveling.
w=37.2; d=52.7; h=46.25; wall=1.2; reinforcement=0.8; flare=0.7; baseBevel=0.35; cols=1; rows=1; ledge=11.4;
scoop=0; slope=45; shelfWidth=0; centers=[0]; labelCols=1; labelRows=1;
label="adhesive"; pocketWidth=30.83; pocketDepth=9.4; recess=0.5; setback=3; shelfDrop=1.5;
shelfZ=h-shelfDrop;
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
        ring(0,0,baseBevel);
        ring(baseBevel);
        ring(h-eps);
    }
    // Add a printable outward ramp and a straight land deep enough for the
    // label recess and its floor. Keep the ramp separate from the wall draft.
    land=ledge>0 ? max(1.6,shelfDrop+recess+wall+0.1) : 1.6;
    if(reinforcement>0) hull() {
        ring(h-land-3);
        ring(h-land,-reinforcement,0,h);
        ring(h-eps,-reinforcement,0,h);
    }
}
// Interior faces are vertical. Only the outside walls follow the case draft.
function face(size,count,index,side,z)=
    (index==1 && side<0) || (index==count && side>0)
    ? side*((size+grow(z))/2-wall)
    : ((index+(side-1)/2)/count-0.5)*(size-wall)-side*wall/2;
module corners(col,row,z,bevel=0) {
    radius=4-wall;
    for(x=[-1,1],y=(scoop>0 && z<h-eps)?[1]:[-1,1])
        translate([face(w,cols,col,x,z)-x*radius,face(d,rows,row,y,z)-y*radius,z])
            cylinder(r=radius-bevel,h=eps);
}
module cavity(col,row) {
    hull() {
        corners(col,row,wall,1.35);
        corners(col,row,wall+1.35);
        if(scoop>0) scoop_sections(scoop,col,row);
        corners(col,row,h-eps);
        corners(col,row,h+eps);
    }
}
// Retention profiles follow the Cullenect sockets in Gridfinity Extended
// (vendor/bin.scad, label_cullenect_socket).
module label_cut() {
    radius=0.5;
    translate([-pocketWidth/2,(d+flare)/2+reinforcement-setback-pocketDepth,shelfZ-recess])
    difference() {
        hull() for(x=[radius,pocketWidth-radius],y=[radius,pocketDepth-radius])
            translate([x,y,0]) cylinder(r=radius,h=recess+shelfDrop+eps);
        if(label=="v2")
            for(y=[-eps,pocketDepth-0.2])
                translate([-eps,y,0.2]) cube([pocketWidth+2*eps,0.2+eps,0.4]);
    }
}
// Each interior shelf projects toward the front from a length divider.
function divider(i)=(i/rows-0.5)*(d-wall);
function slotRear(i)=i==labelRows?(d+flare)/2+reinforcement-setback:divider(i)-wall/2-1;
// Zero width is the original continuous shelf, clipped by the cavity.
module shelf_span() {
    if(shelfWidth==0) translate([-w,0,0]) children();
    else for(c=centers) translate([c-shelfWidth/2,0,0]) children();
}
spanWidth=shelfWidth==0 ? 2*w : shelfWidth;
module shelf(i) {
    front=slotRear(i)-pocketDepth-1;
    support=i==labelRows?ledge:pocketDepth+2;
    overlap=i==labelRows?wall+1:wall/2;
    // Rise from the supporting wall at the chosen angle above the print bed.
    rise=support*tan(slope);
    shelf_span() hull() {
        translate([0,front,shelfZ-wall-recess]) cube([spanWidth,support+overlap,wall+recess]);
        translate([0,front+support,shelfZ-wall-recess-rise]) cube([spanWidth,overlap,wall]);
    }
}
// Sweep the side transition along the scoop. At the front it is a quarter
// circle matching the corner radius. At the floor it is a 1.35 mm chamfer.
module scoop_sections(r,col,row) {
    zc=wall+r;
    frontDraft=row==1?flare/(2*(h-eps)):0;
    yc=face(d,rows,row,-1,zc)+r*sqrt(1+frontDraft*frontDraft);
    start=180+atan(frontDraft);
    for(i=[0:48]) {
        a=start+(270-start)*i/48;
        y=yc+r*cos(a);
        z=zc+r*sin(a);
        blend=1-i/48;
        corner=(4-wall)*blend;
        chamfer=1.35*(1-blend);
        // Local Y points inward along the arc normal. Account for side
        // draft at the actual height of each point on the transition.
        profile=[for(side=[1,-1],j=[0:8])
            let(u=side==1?j/8:1-j/8,
                inset=corner*(1-sin(90*u))+chamfer*(1-u),
                rise=corner*(1-cos(90*u))+chamfer*u)
            [face(w,cols,col,side,z-rise*sin(a))-side*inset,rise]];
        multmatrix([[1,0,0,0],[0,-cos(a),sin(a),y],[0,-sin(a),-cos(a),z],[0,0,0,1]])
            linear_extrude(height=0.001) polygon(profile);
    }
}
// Subtract only empty space so no divider shares coplanar outer faces.
difference() {
    outer();
    difference() {
        union() {
            for(col=[1:cols],row=[1:rows]) cavity(col,row);
            // Open the divider and its rounded corners above a shared shelf.
            if(cols>1 && ledge>0 && labelCols==1)
                for(j=[1:cols-1],i=[1:labelRows]) {
                    x=(j/cols-0.5)*(w-wall);
                    reach=wall/2+4-wall;
                    front=slotRear(i)-pocketDepth-1;
                    row=i==labelRows ? rows : i;
                    if(shelfWidth==0 || abs(x-centers[0]) < (shelfWidth+wall)/2)
                        hull() for(z=[shelfZ,h-eps,h+eps])
                            translate([x-reach,front,z])
                                cube([2*reach,face(d,rows,row,1,z)-front,eps]);
                }
        }
        // Leave a full wall thickness below the recessed label.
        if(ledge>0) for(i=[1:labelRows]) shelf(i);
    }
    if(ledge>0) for(i=[1:labelRows],j=[0:labelCols-1])
        translate([centers[j],slotRear(i)-slotRear(labelRows),0])
            label_cut();
}
