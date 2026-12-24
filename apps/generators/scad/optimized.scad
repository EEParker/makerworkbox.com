// Apply the segment outline once to the entire cell envelope. This avoids
// unioning a second copy of every interior cell with the connector backing.
module workshop_outline(trace,size,padding,connector) {
    module joints(positive) {
        if (connector_intersection_puzzle)
            segment_intersection_connectors(positive,trace,size,padding,connector);
    }
    union() {
        difference() {
            translate(-size/2) square(size);
            joints(false);
        }
        joints(true);
    }
}

module stackable_raw_body(trace,padding,connector) {
    assert(BASEPLATE_DIMENSIONS==[42,42], "The stackable profile uses a 42 mm grid");
    assert(min(padding)>=0, "The stackable profile requires nonnegative padding; reduce plate_size to adjust the drawer fit");
    assert(len([for (axis=trace) for (cell=axis) if (cell!=1) cell])==0,
           "The stackable profile supports whole cells only; disable fractional fillers");
    size=compute_segment_size(trace,padding);
    if (original_coupon && is_undef($outline_only)) reference_raw_body(trace,padding,connector);
    else linear_extrude(4) workshop_outline(trace,size,padding,connector);
}

// Form the bevels and sockets on the low-detail outline. Only the final
// intersection needs to operate on the full triangle set of the grid.
module stackable_body(trace,padding,connector) {
    size=compute_segment_size(trace,padding);
    if (original_coupon) workshop_clipped_outline(trace,padding,connector);
    else intersection() {
        workshop_clipped_outline(trace,padding,connector);
        union() {
            workshop_cells(trace,size,padding,connector);
            let($border_only=true) gridclick_profile_envelope(trace,size,padding,connector);
        }
    }
}

module workshop_section() {
    projection(cut=true) translate([0,0,-.0001]) children();
}

// Keep the repeated row at a common origin so OpenSCAD can cache its union.
// GridClick accepts only whole 42 mm cells in this path.
module workshop_cells(trace,size,padding,connector,section=false) {
    if (len(trace.x)>0 && len(trace.y)>0)
        translate([-size.x/2+padding[_WEST],-size.y/2+padding[_SOUTH]])
        for (y=[connector[_SOUTH] ? -1 : 0:len(trace.y)-(connector[_NORTH] ? 0 : 1)])
            translate([0,y*42]) render()
            for (x=[connector[_WEST] ? -1 : 0:len(trace.x)-(connector[_EAST] ? 0 : 1)])
                translate([x*42,0])
                    if (section) workshop_section() workshop_seat();
                    else workshop_seat();
}

// A planar cut commutes with intersection. Section the chamfered outline,
// repeated cells and borders separately at the stackable profile's cut height.
module stackable_peel(trace,padding,connector) {
    size=compute_segment_size(trace,padding);
    linear_extrude(original_layer) intersection() {
        let($outline_only=true) workshop_section() workshop_clipped_outline(trace,padding,connector);
        union() {
            workshop_cells(trace,size,padding,connector,true);
            let($border_only=true) workshop_section() gridclick_profile_envelope(trace,size,padding,connector);
        }
    }
}
