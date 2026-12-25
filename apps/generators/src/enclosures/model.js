export const boards = {
  rpi4b: ['Raspberry Pi 4 B', 91, 62, 18],
  rpi5: ['Raspberry Pi 5', 91, 62, 18],
  rpizero2w: ['Raspberry Pi Zero 2 W', 71, 36, 16],
  'nodemcu-32s': ['NodeMCU ESP-32S', 54.26, 31.4, 5],
  rak19007: ['RAK WisBlock RAK19007', 66, 36, 9],
};
export const credit =
  'SBC Case Builder and SBC Model Framework by Edward A. Kisiel (hominoids), GPL-3.0-or-later. https://github.com/hominoids/SBC_Case_Builder';
export const library = 'sbc_case_builder.scad';
export function design({ board, part, layers }) {
  if (!Object.hasOwn(boards, board) || !['platter', 'top', 'bottom', 'assembly'].includes(part))
    throw Error('Select a board and part.');
  const [name, w, d, top] = boards[board];
  let extra = 0;
  const holes = [];
  for (const { rise, side, across, up, width, height } of layers) {
    if (!Number.isFinite(rise) || rise < 0 || rise > 100) throw Error('Use 0–100 mm per layer.');
    extra += rise;
    if (side === 'none') continue;
    const axis = ['front', 'rear', 'left', 'right'].indexOf(side);
    const limit = axis < 2 ? w : d;
    if (
      axis < 0 ||
      ![across, up, width, height].every(Number.isFinite) ||
      width < 1 ||
      height < 1 ||
      across - width / 2 < 4 ||
      across + width / 2 > limit - 4 ||
      up - height / 2 < 1 ||
      up + height / 2 > top + extra - 3
    )
      throw Error(
        'Keep the opening 4 mm from the corners, 1 mm above the seam and 3 mm below the top of its layer.',
      );
    holes.push([axis, across, up, width, height]);
  }
  if (extra > 300) throw Error('The stack can add up to 300 mm.');
  const settings = { sbc_model: board, case_offset_tz: extra, output_part: part, openings: holes };
  return {
    name,
    settings,
    call: `// Maker Workbox enclosure. ${credit}
module __Customizer_Limit__() {}
view = "workbox";
case_design = "shell";
// [side (front 0, rear 1, left 2, right 3), center along wall, above seam, width, height]
module lid() {
  for(p=openings) assert(p[1]-p[3]/2>=4 && p[1]+p[3]/2<=(p[0]<2?width:depth)-4 &&
    p[2]-p[4]/2>=1 && p[2]+p[4]/2<=top_height-3, "Check opening position after resizing");
  difference(){
    case_top(case_design);
    for(p=openings) translate([-gap-wallthick,-gap-wallthick,bottom_height+p[2]]) {
      if(p[0]<2) translate([p[1],p[0]==0?depth-wallthick/2:wallthick/2,0])
        cube([p[3],wallthick+1,p[4]],center=true);
      else translate([p[0]==2?wallthick/2:width-wallthick/2,p[1],0])
        cube([wallthick+1,p[3],p[4]],center=true);
    }
  }
}
if(output_part!="top") case_bottom(case_design);
if(output_part=="assembly") {
  translate([pcb_loc_x,pcb_loc_y,bottom_height-pcb_z+pcb_loc_z])
    sbc(sbc_model,cooling,fan_size,gpio_opening,uart_opening,false);
  translate([0,0,16]) lid();
} else if(output_part!="bottom")
  translate([0,output_part=="top"?depth:2*depth+20,case_z]) rotate([180,0,0]) lid();
`,
  };
}

export function program({ settings, call }) {
  return (
    'include <' +
    library +
    '>\n' +
    Object.entries(settings)
      .map(([k, v]) => k + ' = ' + JSON.stringify(v) + ';')
      .join('\n') +
    '\n' +
    call
  );
}
