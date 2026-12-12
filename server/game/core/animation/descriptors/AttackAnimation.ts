import { EventName } from '../../Constants';
import type { Attack } from '../../attack/Attack';
import { AnimationKind } from '../AnimationTypes';
import type { IAnimationDescriptor } from '../AnimationTypes';

/** An attack as it is declared: which unit attacks what (a client may draw an arrow between them) */
export const attackAnimation: IAnimationDescriptor = {
    name: 'attack',
    kinds: [AnimationKind.Attack],
    when: {
        [EventName.OnAttackDeclared]: (event) => event?.isResolved && event?.attack != null,
    },
    build: (event) => {
        const attack: Attack = event.attack;
        return {
            kind: AnimationKind.Attack,
            attackerId: attack.attacker.uuid,
            targetIds: attack.getAllTargets().map((target) => target.uuid),
        };
    },
    summarizeFor: (record) => record,
};
