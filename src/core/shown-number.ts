/**
 * `value` rounded to `digits` decimals for showing, except that an amount above zero never shows as 0:
 * it keeps two significant digits instead, so 0.03 stays "0.03" rather than reading as empty.
 */
export function shownNumber(value: number, digits: number): string {
	const rounded = Number(value.toFixed(digits));
	if (rounded !== 0 || value === 0 || !Number.isFinite(value)) return String(rounded);
	return String(Number(value.toPrecision(2)));
}
