import type { IAnimationDescriptor } from './AnimationTypes';
import { attackAnimation } from './descriptors/AttackAnimation';
import { damageAnimation } from './descriptors/DamageAnimation';
import { defeatAnimation } from './descriptors/DefeatAnimation';

/** Returns every registered animation descriptor. */
export function buildAnimationDescriptors(): IAnimationDescriptor[] {
    return [attackAnimation, damageAnimation, defeatAnimation];
}
