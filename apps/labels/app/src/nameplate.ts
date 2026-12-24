import {api} from './api'
import type {Label} from './types'

export async function restoreNameplate(label:Label) {
  const printer = window.currentPrinter?.()
  const plate = await api.settings()
  if (printer) {
    plate.plate_x = printer.width
    plate.plate_y = printer.depth
  }
  return api.nameplate(label,plate)
}
