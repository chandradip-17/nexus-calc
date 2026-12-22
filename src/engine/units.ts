/** Unit conversion with exact definitional factors. */
import { CalcError } from './core.ts'

export interface Unit { id: string; name: string; symbol: string; /** Multiply by this to reach the base unit. */ k: number; offset?: number; alias?: string[] }
export interface Category { id: string; name: string; units: Unit[] }
const u = (id: string, name: string, symbol: string, k: number, alias: string[] = [], offset?: number): Unit => ({ id, name, symbol, k, alias, offset })

export const CATEGORIES: Category[] = [
  { id: 'length', name: 'Length', units: [u('m', 'Metre', 'm', 1, ['metres', 'meter', 'meters']), u('km', 'Kilometre', 'km', 1000, ['kms', 'kilometres', 'kilometer', 'kilometers']), u('cm', 'Centimetre', 'cm', 0.01, ['centimetres', 'centimeter', 'centimeters']), u('mm', 'Millimetre', 'mm', 0.001, ['millimetres', 'millimeter', 'millimeters']), u('um', 'Micrometre', 'µm', 1e-6, ['micron', 'microns']), u('mi', 'Mile', 'mi', 1609.344, ['miles']), u('yd', 'Yard', 'yd', 0.9144, ['yards']), u('ft', 'Foot', 'ft', 0.3048, ['feet']), u('in', 'Inch', 'in', 0.0254, ['inches']), u('nmi', 'Nautical mile', 'nmi', 1852, ['nautical miles']), u('ly', 'Light year', 'ly', 9460730472580800, ['light years', 'lightyear', 'lightyears'])] },
  { id: 'mass', name: 'Mass', units: [u('kg', 'Kilogram', 'kg', 1, ['kgs', 'kilograms', 'kilo', 'kilos']), u('g', 'Gram', 'g', 0.001, ['grams']), u('mg', 'Milligram', 'mg', 1e-6, ['milligrams']), u('t', 'Tonne', 't', 1000, ['tonnes', 'metric ton', 'metric tons']), u('lb', 'Pound', 'lb', 0.45359237, ['lbs', 'pounds']), u('oz', 'Ounce', 'oz', 0.028349523125, ['ounces']), u('st', 'Stone', 'st', 6.35029318, ['stones']), u('quintal', 'Quintal', 'q', 100, ['quintals'])] },
  { id: 'temperature', name: 'Temperature', units: [u('C', 'Celsius', '°C', 1, ['celsius', 'centigrade', '°c', 'deg c'], 273.15), u('F', 'Fahrenheit', '°F', 5 / 9, ['fahrenheit', '°f', 'deg f'], 459.67), u('K', 'Kelvin', 'K', 1, ['kelvin', 'kelvins'], 0)] },
  { id: 'area', name: 'Area', units: [u('m2', 'Square metre', 'm²', 1, ['sq m', 'square metres', 'square meters', 'square meter', 'sqm']), u('km2', 'Square kilometre', 'km²', 1e6, ['sq km', 'square kilometres', 'square kilometers']), u('cm2', 'Square centimetre', 'cm²', 1e-4, ['sq cm']), u('ha', 'Hectare', 'ha', 10000, ['hectares']), u('acre', 'Acre', 'ac', 4046.8564224, ['acres']), u('ft2', 'Square foot', 'ft²', 0.09290304, ['sq ft', 'square feet', 'sqft']), u('yd2', 'Square yard', 'yd²', 0.83612736, ['sq yd', 'square yards', 'gaj']), u('mi2', 'Square mile', 'mi²', 2589988.110336, ['square miles', 'sq mi'])] },
  { id: 'volume', name: 'Volume', units: [u('L', 'Litre', 'L', 1, ['l', 'litres', 'liter', 'liters']), u('mL', 'Millilitre', 'mL', 0.001, ['ml', 'millilitres', 'milliliters']), u('m3', 'Cubic metre', 'm³', 1000, ['cubic metres', 'cubic meters']), u('cm3', 'Cubic centimetre', 'cm³', 0.001, ['cc']), u('gal', 'US gallon', 'gal', 3.785411784, ['gallon', 'gallons']), u('ukgal', 'UK gallon', 'gal (UK)', 4.54609, ['uk gallons']), u('pt', 'US pint', 'pt', 0.473176473, ['pint', 'pints']), u('cup', 'US cup', 'cup', 0.2365882365, ['cups']), u('floz', 'US fluid ounce', 'fl oz', 0.0295735295625, ['fluid ounces']), u('tbsp', 'US tablespoon', 'tbsp', 0.01478676478125, ['tablespoons', 'tablespoon']), u('tsp', 'US teaspoon', 'tsp', 0.00492892159375, ['teaspoons', 'teaspoon']), u('ft3', 'Cubic foot', 'ft³', 28.316846592, ['cubic feet'])] },
  { id: 'speed', name: 'Speed', units: [u('m/s', 'Metre per second', 'm/s', 1, ['mps', 'metres per second', 'meters per second']), u('km/h', 'Kilometre per hour', 'km/h', 1 / 3.6, ['kmh', 'kph', 'kmph', 'km per hour']), u('mph', 'Mile per hour', 'mph', 0.44704, ['miles per hour']), u('knot', 'Knot', 'kn', 1852 / 3600, ['knots']), u('ft/s', 'Foot per second', 'ft/s', 0.3048, ['feet per second'])] },
  { id: 'time', name: 'Time', units: [u('s', 'Second', 's', 1, ['sec', 'secs', 'seconds']), u('ms', 'Millisecond', 'ms', 0.001, ['milliseconds']), u('min', 'Minute', 'min', 60, ['mins', 'minutes']), u('h', 'Hour', 'h', 3600, ['hr', 'hrs', 'hours']), u('d', 'Day', 'd', 86400, ['day', 'days']), u('wk', 'Week', 'wk', 604800, ['week', 'weeks']), u('yr', 'Year (365.25 days)', 'yr', 31557600, ['year', 'years'])] },
  { id: 'data', name: 'Data', units: [u('B', 'Byte', 'B', 1, ['bytes']), u('bit', 'Bit', 'bit', 0.125, ['bits']), u('kB', 'Kilobyte', 'kB', 1e3, ['kb', 'kilobytes']), u('MB', 'Megabyte', 'MB', 1e6, ['mb', 'megabytes']), u('GB', 'Gigabyte', 'GB', 1e9, ['gb', 'gigabytes']), u('TB', 'Terabyte', 'TB', 1e12, ['tb', 'terabytes']), u('KiB', 'Kibibyte', 'KiB', 1024, ['kibibytes']), u('MiB', 'Mebibyte', 'MiB', 1024 ** 2, ['mebibytes']), u('GiB', 'Gibibyte', 'GiB', 1024 ** 3, ['gibibytes'])] },
  { id: 'energy', name: 'Energy', units: [u('J', 'Joule', 'J', 1, ['joules']), u('kJ', 'Kilojoule', 'kJ', 1000, ['kilojoules']), u('cal', 'Calorie', 'cal', 4.184, ['calories']), u('kcal', 'Kilocalorie', 'kcal', 4184, ['kilocalories']), u('Wh', 'Watt hour', 'Wh', 3600, ['watt hours']), u('kWh', 'Kilowatt hour', 'kWh', 3.6e6, ['kwh', 'kilowatt hours']), u('eV', 'Electronvolt', 'eV', 1.602176634e-19, ['electronvolts']), u('BTU', 'British thermal unit', 'BTU', 1055.05585262, ['btu'])] },
  { id: 'pressure', name: 'Pressure', units: [u('Pa', 'Pascal', 'Pa', 1, ['pascals']), u('kPa', 'Kilopascal', 'kPa', 1000, ['kilopascals']), u('bar', 'Bar', 'bar', 1e5, ['bars']), u('atm', 'Atmosphere', 'atm', 101325, ['atmospheres']), u('psi', 'Pound per square inch', 'psi', 6894.757293168361, []), u('mmHg', 'Millimetre of mercury', 'mmHg', 133.322387415, [])] },
  { id: 'angle', name: 'Angle', units: [u('deg', 'Degree', '°', Math.PI / 180, ['degree', 'degrees']), u('rad', 'Radian', 'rad', 1, ['radian', 'radians']), u('grad', 'Gradian', 'gon', Math.PI / 200, ['gradians']), u('turn', 'Full turn', 'turn', 2 * Math.PI, ['turns', 'revolutions']), u('arcmin', 'Arcminute', '′', Math.PI / 10800, ['arcminutes']), u('arcsec', 'Arcsecond', '″', Math.PI / 648000, ['arcseconds'])] },
]
export function convert(value: number, from: Unit, to: Unit): number {
  if (!Number.isFinite(value)) throw new CalcError('Enter a number to convert.')
  if (from === to) return value
  if (from.offset !== undefined && to.offset !== undefined) {
    const kelvin = (value + from.offset) * from.k
    if (kelvin < -1e-9) throw new CalcError('That is below absolute zero.')
    return Number((kelvin / to.k - to.offset).toPrecision(13))
  }
  return Number(((value * from.k) / to.k).toPrecision(14))
}
export function findUnit(name: string): { unit: Unit; category: Category } | null {
  const raw = name.trim().replace(/\.$/, '')
  for (const test of [(q: Unit) => q.id === raw || q.symbol === raw, (q: Unit) => [q.id, q.symbol, q.name, ...(q.alias ?? [])].some((s) => s.toLowerCase() === raw.toLowerCase())]) {
    for (const category of CATEGORIES) { const unit = category.units.find(test); if (unit) return { unit, category } }
  }
  return null
}
export const showNumber = (x: number): string => { const a = Math.abs(x); return a !== 0 && (a >= 1e15 || a < 1e-6) ? x.toExponential(8).replace(/\.?0+e/, 'e').replace('e+', 'e') : String(Number(x.toPrecision(10))) }
