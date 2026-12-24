// SPDX-License-Identifier: MIT
// Bambu Studio needs a complete build volume to read plate assignments.
// Generic projects describe the bed without selecting a vendor printer.
export function customBed(width, depth, printer) {
  const nozzle = printer?.nozzle ?? 0.4;
  return {
    printer_technology: 'FFF',
    printer_model: 'Custom',
    printer_settings_id: 'Maker Workbox ' + nozzle + ' nozzle',
    print_settings_id: 'Standard',
    nozzle_diameter: [String(nozzle)],
    printable_area: ['0x0', width + 'x0', width + 'x' + depth, '0x' + depth],
    printable_height: String(printer?.height ?? 180),
  };
}
