// Workshop stackable seats and joint placement.
// GridFlock owns segment planning and joint placement. GridClick uses a
// dovetail halves at segment junctions and full pairs at uninterrupted grid intersections.
function gridclick_joint_clearance() =
    !is_undef(original_joint_adjustment) ? .15+original_joint_adjustment :
    is_undef(original_joint_clearance) ? .25-.2*intersection_puzzle_fit : original_joint_clearance;

module gridclick_half_key() {
    polygon([[-1.6,0],[-1.6,-1.2],[0,-1.2],[2,-1.6],[2,0]]);
}

module gridclick_half_socket() {
    // Fit adjusts clearance, not neck thickness. Keep both settings printable.
    // Offset the complete socket before splitting it, so a negative value
    // does not create an artificial web along the half-joint centerline.
    clearance=gridclick_joint_clearance();
    mirror([1,0]) intersection() {
        offset(delta=clearance) union() {
            gridclick_half_key(); mirror([0,1]) gridclick_half_key();
        }
        translate([-10,-10]) square([20,10+max(0,clearance)]);
    }
}

module gridclick_coupon_connectors(positive) {
    module key() { gridclick_half_key(); mirror([0,1]) gridclick_half_key(); }
    if (positive) {
        translate([25,0]) key();
        translate([0,25]) rotate(90) key();
    } else {
        translate([-25,0]) offset(delta=gridclick_joint_clearance()) key();
        translate([0,-25]) rotate(90) offset(delta=gridclick_joint_clearance()) key();
    }
}

module stackable_body(trace,padding,connector) {
    size=compute_segment_size(trace,padding);
    whole_size=is_undef($original_drawer_size) ? size : $original_drawer_size;
    local_center=is_undef($original_segment_center) ? [0,0] : $original_segment_center;
    radius=min(plate_corner_radius,min(whole_size)/2);
    assert(plate_corner_radius>=0, "Outer corner radius must be nonnegative");
    assert(original_chamfer>=0 && original_chamfer<=.4, "Outer chamfer must be between 0 and 0.4 mm");
    difference() {
        stackable_raw_body(trace,padding,connector);
        // Only corners on two external drawer edges are rounded. Split
        // boundaries and their puzzle roots retain their original geometry.
        if (radius>0) for (corner=[
            [_WEST,_SOUTH,-1,-1],[_EAST,_SOUTH,1,-1],
            [_WEST,_NORTH,-1,1],[_EAST,_NORTH,1,1]
        ]) if (!is_undef($original_drawer_size) || (!connector[corner[0]] && !connector[corner[1]]))
            translate([corner[2]*whole_size.x/2-local_center.x,corner[3]*whole_size.y/2-local_center.y,-.01])
                scale([-corner[2],-corner[3],1]) linear_extrude(4.02)
                    difference() {
                        square([radius,radius]);
                        translate([radius,radius]) circle(r=radius,$fn=64);
                    }
        if (original_chamfer>0) difference() {
            translate([-size.x/2-5,-size.y/2-5,-.01]) cube([size.x+10,size.y+10,4.02]);
            union() {
                translate([-local_center.x,-local_center.y,0])
                    gridclick_chamfer_envelope(whole_size,radius,original_chamfer);
                // Preserve the complete keys, sockets and backing at seams,
                // including full joints near an outside edge.
                if (connector_intersection_puzzle)
                    translate([0,0,-.01]) linear_extrude(4.02) offset(1.2)
                        union() {
                            segment_intersection_connectors(true,trace,size,padding,connector);
                            segment_intersection_connectors(false,trace,size,padding,connector);
                        }
            }
        }
    }
}

module gridclick_chamfer_envelope(size,radius,chamfer) {
    // Explicit rings avoid nearly coincident faces from thin-slice hulls.
    function ring(inset)=radius==0 ? [
        [-size.x/2+inset,-size.y/2+inset],[size.x/2-inset,-size.y/2+inset],
        [size.x/2-inset,size.y/2-inset],[-size.x/2+inset,size.y/2-inset]
    ] : let(r=max(radius-inset,0)) [for(c=[0:3],k=[0:16]) let(
        sx=c==0||c==3?1:-1,sy=c<2?1:-1,angle=c*90+k*90/16)
        [sx*(size.x/2-inset-r)+r*cos(angle),sy*(size.y/2-inset-r)+r*sin(angle)]];
    profiles=[ring(chamfer),ring(0),ring(0),ring(chamfer)];
    levels=[0,chamfer,4-chamfer,4];
    n=len(profiles[0]);
    faces=concat(
        [[for(i=[n-1:-1:0]) i]],
        [for(j=[0:2],i=[0:n-1]) [j*n+i,j*n+(i+1)%n,(j+1)*n+(i+1)%n,(j+1)*n+i]],
        [[for(i=[0:n-1]) 3*n+i]]);
    polyhedron(points=[for(j=[0:3],p=profiles[j]) [p.x,p.y,levels[j]]],
        faces=[for(face=faces) [for(i=[len(face)-1:-1:0]) face[i]]],convexity=4);
}

// Shorten straight cell walls without scaling the slopes or corner radii.
module gridclick_sized_cell(width,depth) {
    if (min(width,depth)<8) cube([width,depth,4]);
    else for (ix=[0,1],iy=[0,1]) {
        shift=[ix*(width-42),iy*(depth-42),0];
        translate(shift) intersection() {
            workshop_seat();
            translate([ix==0 ? 0 : 42-width/2,iy==0 ? 0 : 42-depth/2,-.01])
                cube([width/2,depth/2,4.02]);
        }
    }
}

module gridclick_partial_borders(trace,size,padding,connector) {
    function border_entries(start,width,low) =
        original_border_style!="half" ? [[start,width,true,false]] :
        let(n=floor(width/21),rest=width-n*21) concat(
            rest>0 ? [[start+(low ? 0 : n*21),rest,true,true]] : [],
            n>0 ? [for (i=[0:n-1]) [start+(low ? rest : 0)+i*21,21,true,false]] : []);
    function entries(axis,low,high) = concat(
        padding[low]>0 ? border_entries(-size[axis]/2,padding[low],true) : [],
        len(trace[axis])>0 ? [for (i=[connector[low] ? -1 : 0:len(trace[axis])-(connector[high] ? 0 : 1)])
            [-size[axis]/2+padding[low]+i*42,42,false,false]] : [],
        padding[high]>0 ? border_entries(size[axis]/2-padding[high],padding[high],false) : []);
    for (x=entries(0,_WEST,_EAST),y=entries(1,_SOUTH,_NORTH)) if (x[2] || y[2]) {
        if (x[3] || y[3]) translate([x[0],y[0],0]) cube([x[1],y[1],4]);
        else {
        nx=ceil(x[1]/42); ny=ceil(y[1]/42);
        for (ix=[0:nx-1],iy=[0:ny-1])
            translate([x[0]+ix*x[1]/nx,y[0]+iy*y[1]/ny,0])
                gridclick_sized_cell(x[1]/nx,y[1]/ny);
        }
    }
}

// The permitted solid volume comes only from the symmetric profile.
// Include neighboring cells so a key can cross a seam without filling a bin seat.
module gridclick_profile_envelope(trace,size,padding,connector) {
    if (original_coupon) difference() {
        translate([-28,-28,0]) cube([56,56,4]);
        translate([-21,-21,-.01]) cube([42,42,4.02]);
    }
    if (len(trace.x)>0 && len(trace.y)>0)
        for (x=[connector[_WEST] ? -1 : 0:len(trace.x)-(connector[_EAST] ? 0 : 1)],
             y=[connector[_SOUTH] ? -1 : 0:len(trace.y)-(connector[_NORTH] ? 0 : 1)])
            navigate_cell(size,trace,padding,[x,y])
                translate([-21,-21,0]) workshop_seat();
    if (original_border_style=="partial" || original_border_style=="half") gridclick_partial_borders(trace,size,padding,connector);
    else linear_extrude(4) {
        if (padding[_NORTH]>0) translate([-size.x/2-3,size.y/2-padding[_NORTH]]) square([size.x+6,padding[_NORTH]]);
        if (padding[_SOUTH]>0) translate([-size.x/2-3,-size.y/2]) square([size.x+6,padding[_SOUTH]]);
        if (padding[_WEST]>0) translate([-size.x/2,-size.y/2-3]) square([padding[_WEST],size.y+6]);
        if (padding[_EAST]>0) translate([size.x/2-padding[_EAST],-size.y/2-3]) square([padding[_EAST],size.y+6]);
    }
}

module stackable_raw_body(trace,padding,connector) {
    assert(BASEPLATE_DIMENSIONS==[42,42], "The stackable profile uses a 42 mm grid");
    assert(min(padding)>=0, "The stackable profile requires nonnegative padding; reduce plate_size to adjust the drawer fit");
    assert(len([for (axis=trace) for (cell=axis) if (cell!=1) cell])==0,
           "The stackable profile supports whole cells only; disable fractional fillers");
    size=compute_segment_size(trace,padding);
    module joints(positive) {
        if (connector_intersection_puzzle)
            segment_intersection_connectors(positive,trace,size,padding,connector);
    }
    union() {
        if (len(trace.x)>0 && len(trace.y)>0) difference() {
            union() for (x=[0:len(trace.x)-1],y=[0:len(trace.y)-1])
                navigate_cell(size,trace,padding,[x,y])
                    translate([-21,-21,0]) workshop_seat();
            translate([0,0,-.01]) linear_extrude(4.02) joints(false);
        }
        // Resolve coplanar puzzle roots in 2D before extrusion. Performing
        // these cuts between separate solids leaves zero-width slivers.
        intersection() {
          gridclick_profile_envelope(trace,size,padding,connector);
          linear_extrude(4) union() {
            difference() {
                union() {
                    if (padding[_NORTH]>0) translate([-size.x/2,size.y/2-padding[_NORTH]]) square([size.x,padding[_NORTH]]);
                    if (padding[_SOUTH]>0) translate([-size.x/2,-size.y/2]) square([size.x,padding[_SOUTH]]);
                    if (padding[_WEST]>0) translate([-size.x/2,-size.y/2]) square([padding[_WEST],size.y]);
                    if (padding[_EAST]>0) translate([size.x/2-padding[_EAST],-size.y/2]) square([padding[_EAST],size.y]);
                    // Local root backing; physical bin fit still needs testing.
                    intersection() {
                        translate([-size.x/2,-size.y/2]) square(size);
                        offset(.8) union() { joints(false);joints(true); }
                    }
                }
                joints(false);
            }
            joints(true);
          }
        }
    }
}

module stackable_peel(trace,padding,connector) {
    linear_extrude(original_layer)
        projection(cut=true) translate([0,0,-.0001]) stackable_body(trace,padding,connector);
}

module stackable_output(trace,padding,connector,index) {
    assert(original_copies>=1 && original_copies==floor(original_copies));
    assert(original_layer>0 && abs(4/original_layer-round(4/original_layer))<.00001);
    assert(original_part=="body" || original_part=="peel" || original_part=="stack");
    if (original_part=="body") stackable_body(trace,padding,connector);
    if (original_part=="peel") stackable_peel(trace,padding,connector);
    if (original_part=="stack") {
        for (i=[0:original_copies-1]) translate([0,0,i*(4+original_layer)])
            color("SteelBlue") stackable_body(trace,padding,connector);
        if (original_copies>1) for (i=[0:original_copies-2]) translate([0,0,4+i*(4+original_layer)])
            color("Orange") stackable_peel(trace,padding,connector);
    }
}
