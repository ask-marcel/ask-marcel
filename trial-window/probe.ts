import { dlopen } from 'bun:ffi';
import path from 'node:path';

// Stands in for ask-marcel.exe: a console program made by `bun build --compile`. It starts a console program with no window, as
// ask-marcel starts its tools, writes what it saw into a file, and ends with code 7.
const [folder = '.', label = 'probe', seconds = '3'] = process.argv.slice(2);

const consoleWindow = (): string => {
  try {
    const { symbols: kernel } = dlopen('kernel32.dll', { GetConsoleWindow: { args: [], returns: 'u64' } });
    const { symbols: user } = dlopen('user32.dll', { IsWindowVisible: { args: ['u64'], returns: 'i32' } });
    const window = kernel.GetConsoleWindow();
    if (BigInt(window) === 0n) return 'none';
    return user.IsWindowVisible(window) === 0 ? 'hidden' : 'visible';
  } catch (error) {
    return `not known: ${String(error)}`;
  }
};

const seen = { console: consoleWindow(), child: '' };
const child = Bun.spawnSync(['cmd', '/c', 'echo from the child'], { windowsHide: true, stdout: 'pipe', stderr: 'pipe' });
seen.child = child.stdout.toString().trim();
console.log('a line for nobody');
Bun.spawnSync(['ping', '-n', '2', '127.0.0.1'], { windowsHide: true });
await Bun.write(path.join(folder, `${label}.json`), JSON.stringify(seen));
await Bun.sleep(Number(seconds) * 1000);
process.exit(7);
