// Maker Workbox adaptation of smkent's Gridfinity Rugged Storage Box, CC BY-SA 4.0.
// Printed exterior down. The stacking base lowers the bin seat and raises
// the inside of the lid by the same amount.
module bin_feet() {
    deck = Wall_Thickness + (Gridfinity_Stackable ? stackable_plate_offset : 0);
    tip = deck + top_height - 0.5;
    // Shorten the hinge axis approach by 0.5 mm at each end for the closing arc.
    module ring_outline(w, z, h, radius) {
        translate([0,0,z]) linear_extrude(h)
        offset(r=radius, $fn=24) square([w-2*radius,w-2*radius-1], center=true);
    }
    module foot() {
        difference() {
            union() {
                ring_outline(40.6, deck-0.1, tip-deck-4.1, 3.6);
                hull() {
                    ring_outline(40.6, tip-4.3, 0.1, 3.6);
                    ring_outline(36.6, tip-2.3, 0.1, 1.6);
                }
                ring_outline(36.6, tip-2.3, 1.5, 1.6);
                hull() {
                    ring_outline(36.6, tip-0.9, 0.1, 1.6);
                    ring_outline(35, tip-0.1, 0.1, 0.8);
                }
            }
            // A 45 degree inner transition keeps the long shank light.
            ring_outline(37.4, deck-0.2, tip-deck-4.8, 2);
            hull() {
                ring_outline(37.4, tip-5.1, 0.1, 2);
                ring_outline(32.6, tip-2.7, 0.1, 1.2);
            }
            ring_outline(32.6, tip-2.7, 2.9, 1.2);
        }
    }
    for (i=[0:Width-1], j=[0:Length-1])
        translate([(i-(Width-1)/2)*l_grid,(j-(Length-1)/2)*l_grid,0]) foot();
}
