// Describe the project using installed preset identifiers. Leave tuning and
// machine start/end commands to the slicer. Dimensions are in millimetres.
export function profiles() {
  const result = {};
  for (const id of ['h3c','x1c','x2d']) {
    const model = id.toUpperCase(), dual = id === 'x2d', large = id === 'h3c';
    const pairs = result[id] = {};
    for (const body of ['PLA','PETG']) {
      for (const peel of [body === 'PLA' ? 'PETG' : 'PLA', 'Support']) {
        const support = peel === 'Support';
        const names = {PLA:'PLA Basic', PETG:'PETG HF', Support:'Support For PLA/PETG'};
        const swap = body === 'PLA' ? ['0','90','900','0'] : ['0','900','90','0'];
        pairs[body+'-'+peel] = {
          printer_technology:'FFF', printer_model:'Bambu Lab '+model, printer_variant:'0.4',
          printer_settings_id:'Bambu Lab '+(id === 'x1c' ? 'X1 Carbon' : model)+' 0.4 nozzle',
          print_settings_id:'0.20mm Standard @BBL '+model,
          nozzle_diameter: dual ? ['0.4','0.4'] : ['0.4'],
          extruder_type:dual ? ['Direct Drive','Bowden'] : ['Direct Drive'],
          printable_area:large ? ['0x0','330x0','330x320','0x320'] : ['0x0','256x0','256x256','0x256'],
          printable_height:large ? '325':'256',
          // Bambu Support For PLA/PETG inherits fdm_filament_pla and sets the support flag.
          filament_colour:['#4288CC','#F2A43A'], filament_type:[body,support?'PLA':peel],
          filament_is_support:['0',support?'1':'0'], filament_diameter:['1.75','1.75'],
          filament_settings_id:[body,peel].map(m=>large||m==='Support' ? 'Bambu '+names[m]+' @BBL '+model : 'Generic '+m),
          flush_volumes_matrix:dual ? [...swap,...swap] : swap,
          wipe_tower_x:[dual?'25.5':'5.0'], wipe_tower_y:[large?'290.0':'221.0'],
          raft_layers:'0', raft_first_layer_expansion:'0',
          enable_prime_tower:'1', enable_support:'0', layer_height:'0.2', initial_layer_print_height:'0.2'
        };
      }
    }
  }
  return result;
}
