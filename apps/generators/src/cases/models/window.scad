// Maker Workbox adaptation of smkent's Gridfinity Rugged Storage Box.
// CC BY-SA 4.0. See LICENSE. Printed with the exterior face on the bed.
module window_lid() {
    echo("WINDOW", $b_bottom_outer_height, $b_top_outer_height,
         $b_inner_length/2+$b_hinge_screw_offset, top_hinge_eyelet_position_tolerance);
    module slab(z,h,delta,r) {
        translate([0,0,z]) linear_extrude(h)
        offset(r=r,$fn=48)
        square([Panel_X+2*delta-2*r, Panel_Y+2*delta-2*r],center=true);
    }
    // Leave the ends of the retaining ring open for one layer so the
    // slicer can trace uninterrupted rails from one supported edge to the other.
    retain = Gridfinity_Stackable && Hold_Bins;
    grid = Gridfinity_Stackable ? retain : Crossbars;
    along_x = grid && (Width==1 || Length==1) ? Length>1 : Width>=Length;
    module pocket() {
        slab(Seat_Z,Resume_Z-Seat_Z,Play,3+Play);
        dx = along_x ? Panel_X+2*Play : Panel_X-6;
        dy = along_x ? Panel_Y-6 : Panel_Y+2*Play;
        translate([-dx/2,-dy/2,Resume_Z-0.01]) cube([dx,dy,Layer_MM+0.01]);
    }
    // Preserve the original stacking sockets and the 1.6 mm mating gap.
    // Cut a window in each cell, with one uninterrupted seat above the grid.
    if (Gridfinity_Stackable) {
        difference() {
            union() {
                custom_top();
                slab(Seat_Z-0.4,Resume_Z-Seat_Z+1.6,3,6);
            }
            for(i=[0:Width-1], j=[0:Length-1])
                translate([(i-(Width-1)/2)*42,(j-(Length-1)/2)*42,-0.1])
                    linear_extrude(height=Seat_Z+0.2)
                    offset(r=2,$fn=36) square([21,21],center=true);
            pocket();
            slab(Resume_Z-0.01,40,-3,3);
        }
        // Support the hollow feet on two perpendicular layers above the sheet.
        // Keep the full insertion pocket open until the pause.
        if (retain) difference() {
            bin_feet();
            slab(-0.1,Resume_Z+2*Layer_MM+0.1,Play,3+Play);
        }
    } else {
    // Support the sheet from below and trap its edge on resuming.
    difference() {
        union() {
            rbox_body();
            slab(0,Resume_Z+1.2,3,6);
        }
        slab(-0.1,Resume_Z+4,-3,3);
        pocket();
    }
    }
    // Tie each bar into the frame beyond the sheet clearance.
    if (grid) {
        anchor = Play+1;
        half = retain ? 3.5 : 1.2;
        h = retain ? Resume_Z + 2*Layer_MM + 0.1 : Wall_Thickness+h_lip;
        if (Width>1) for(i=[1:Width-1]) {
            z = Resume_Z+(along_x ? Layer_MM : 0);
            translate([(i-Width/2)*l_grid,-Panel_Y/2-anchor,z])
                translate([-half,0,0]) cube([2*half,Panel_Y+2*anchor,h-z]);
        }
        if (Length>1) for(i=[1:Length-1]) {
            z = Resume_Z+(along_x ? 0 : Layer_MM);
            translate([-Panel_X/2-anchor,(i-Length/2)*l_grid-half,z])
                cube([Panel_X+2*anchor,2*half,h-z]);
        }
    }
}
