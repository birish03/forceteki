import { ProfileStore } from '../profiles/ProfileStore';

/**
 * The host's tool for the profiles of a self-hosted server, run beside the server by `selfhost/profiles.sh`:
 *   list             every profile, with its decks and devices
 *   reset <name>     forgets the profile's picture lock: the next to open the profile picks a new one
 *   delete <name>    deletes the profile and its decks
 */
export async function manageProfilesAsync(folder: string, args: string[]): Promise<string> {
    const [command, ...rest] = args;
    const store = new ProfileStore(folder);
    const profiles = await store.getAllAsync();

    if (command === 'list') {
        return profiles.length === 0 ? 'No profiles yet.' : profiles.map((profile) => {
            const lock = profile.lock ? '' : ', waiting for a new lock';
            return `${profile.name}: ${profile.decks.length} decks, ${profile.devices.length} devices${lock}`;
        }).join('\n');
    }

    const name = rest.join(' ');
    if (!name || (command !== 'reset' && command !== 'delete')) {
        throw new Error('Use: list, reset <name> or delete <name>');
    }
    const profile = profiles.find((candidate) => candidate.name.toLowerCase() === name.toLowerCase());
    if (!profile) {
        throw new Error(`There is no profile called ${name}. There are: ${profiles.map((candidate) => candidate.name).join(', ') || 'none'}`);
    }
    if (command === 'delete') {
        await store.deleteAsync(profile.id);
        return `Deleted ${profile.name} and its ${profile.decks.length} decks.`;
    }
    await store.saveAsync({ ...profile, lock: null });
    return `Forgot ${profile.name}'s lock. The next to open the profile picks a new one, so tell them to do it now.`;
}

if (require.main === module) {
    manageProfilesAsync(process.env.PROFILES_DIR || 'profiles', process.argv.slice(2)).then(
        (answer) => console.log(answer),
        (error) => {
            console.error(error.message);
            process.exitCode = 1;
        }
    );
}
