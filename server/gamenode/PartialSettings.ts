/** The range of a number setting, inclusive */
export interface ISettingLimits {
    min: number;
    max: number;
}

/**
 * A change to a group of settings, as a command sends it: an object with only the fields named, each optional, booleans
 * as booleans and numbers whole and in range. Returns the change, or null if the value is not one or changes nothing.
 */
export function parsePartialSettings<TChange extends object>(
    value: unknown,
    booleanFields: readonly string[],
    numberLimits: Readonly<Record<string, ISettingLimits>>
): Partial<TChange> | null {
    if (value == null || typeof value !== 'object' || Array.isArray(value)) {
        return null;
    }
    const change: Record<string, boolean | number> = {};
    for (const [field, fieldValue] of Object.entries(value)) {
        if (booleanFields.includes(field)) {
            if (typeof fieldValue !== 'boolean') {
                return null;
            }
            change[field] = fieldValue;
        } else if (Object.prototype.hasOwnProperty.call(numberLimits, field)) {
            const limits = numberLimits[field];
            if (!Number.isInteger(fieldValue) || fieldValue < limits.min || fieldValue > limits.max) {
                return null;
            }
            change[field] = fieldValue;
        } else {
            return null;
        }
    }
    return Object.keys(change).length > 0 ? change as Partial<TChange> : null;
}
