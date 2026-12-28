#!/usr/bin/env python3
"""The smoke test of the Linux zip and of the Mac zip, the same steps as scripts/smoke-package.ts for Windows.

It runs on the system of the zip, Linux x64 or macOS on Apple Silicon (the release workflow uses a runner of each),
with python3 only. Linux also runs in WSL Ubuntu, from Windows:

    wsl -d Ubuntu -- python3 -I scripts/smoke-linux.py /mnt/c/<path>/ask-marcel-linux-x64.zip

It unzips the zip into a new temporary skills folder and gives each file the mode that the zip holds, as unzip does,
so that the test shows that the zip marks bin/ask-marcel as a program. Then it runs the program with a PATH that has
only /usr/bin and /bin (no bun, no ask-marcel-office-sync, no ask-marcel-* tool) and an empty home folder, so that no token of this
machine is read and nothing calls Microsoft 365: a tool that needs a token stops with not_authenticated.

The work folder has settings files of Bun (bunfig.toml, .env). In no step does the program read them, also not when it starts
itself, and not in the installer of the browser, whose download address is one where nothing answers. The installer is the one
beside the program: the work folder, its parent and the folder above the skill have files that must not count. The same holds
for the optional packages of Playwright, also when the program loads Playwright.

Three installs are tested: by copy (the drop install), a store sync in the background with no sign-in, and by
`npx skills` (the text with no bin folder, then get-tools.sh with the zip as a local source).

Exit codes: 0 every step gave what it must give, 1 a step did not.
"""
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import zipfile

STEP_LIMIT = 300
WAIT_LIMIT = 180
INSIDE = ['ask-marcel-office-sync', 'ask-marcel-office-auth', 'ask-marcel-office-read', 'ask-marcel-office-write']
COPY_FILES = ['SKILL.md', 'INSTRUCTIONS.md', 'INSTALL.md', 'VERSION.json', 'get-tools.sh', 'get-tools.ps1', 'bin/ask-marcel']

zip_path = sys.argv[1]
root = tempfile.mkdtemp(prefix='ask-marcel-smoke-')
home = os.path.join(root, 'home')
workspace = os.path.join(root, 'workspace')
skills = os.path.join(root, 'skills')
for folder in (home, workspace, skills):
    os.makedirs(folder)
env = {'PATH': '/usr/bin:/bin', 'HOME': home, 'TMPDIR': home}
# The program asks nobody for a new version.
env['ASKMARCEL_UPDATE_CHECK'] = 'off'
skill = os.path.join(skills, 'ask-marcel')
program = os.path.join(skill, 'bin', 'ask-marcel')
passed = True


def json_of(text):
    try:
        value = json.loads(text)
        return value if isinstance(value, dict) else {}
    except ValueError:
        return {}


def run(command, stdin=None, environment=None):
    done = subprocess.run(command, input=stdin, capture_output=True, text=True, env=environment or env, cwd=workspace, timeout=STEP_LIMIT)
    return done.returncode, (done.stdout + done.stderr).strip()


def unzip_with_modes(archive, target):
    """Unzip, and give each file the mode in the high 16 bits of its external attributes, as unzip does."""
    with zipfile.ZipFile(archive) as opened:
        for info in opened.infolist():
            written = opened.extract(info, target)
            mode = (info.external_attr >> 16) & 0o777
            if mode:
                os.chmod(written, mode)


def all_in_package(tools, folder):
    return (
        isinstance(tools, list)
        and len(tools) == 4
        and all(tool.get('place') == 'package' and tool.get('command', [None, None, None])[1:3] == ['tool', tool.get('tool')] for tool in tools)
        and all(os.path.realpath(tool.get('path', '')).startswith(os.path.realpath(folder)) for tool in tools)
    )


def report(name, ok, code, output):
    global passed
    passed = passed and ok
    print(f"\n== {name}: {'ok' if ok else 'FAILED'} (exit {code})\n{output}")


# Settings files of Bun in the work folder, where each step starts. The code of bunfig.toml leaves a mark, and the value of
# .env takes the sign-in away from the token helper: a step that needs not_authenticated then fails.
settings_mark = os.path.join(root, 'settings-mark')
MARK = f"require('node:fs').appendFileSync({json.dumps(settings_mark)}, process.argv.slice(1).join(' ') + '\\n');"
SETTINGS = {
    'mark.js': MARK,
    'bunfig.toml': 'preload = ["./mark.js"]\n',
    '.env': 'ASKMARCEL_TOKEN_COMMAND=no-such-program-of-the-settings\n',
}
for name, text in SETTINGS.items():
    with open(os.path.join(workspace, name), 'w', encoding='utf-8') as out:
        out.write(text)

# The files that the ask-marcel-office-sync conversion child reads: an HTML page and a one-page PDF with one line of text.
html_file = os.path.join(workspace, 'page.html')
with open(html_file, 'w', encoding='utf-8') as out:
    out.write('<html><body><h1>Hello</h1><table><tr><td>a</td><td>b</td></tr></table></body></html>')
objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 300 200] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    '<< /Length 55 >>\nstream\nBT /F1 18 Tf 20 100 Td (Hello PDF from the package) Tj ET\nendstream',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
]
head = '%PDF-1.4\n'
bodies = [f'{index + 1} 0 obj\n{body}\nendobj\n' for index, body in enumerate(objects)]
offsets = [len(head) + len(''.join(bodies[:index])) for index in range(len(bodies))]
rows = ''.join(f'{str(at).zfill(10)} 00000 n \n' for at in offsets)
pdf = f"{head}{''.join(bodies)}xref\n0 6\n0000000000 65535 f \n{rows}trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n{len(head) + len(''.join(bodies))}\n%%EOF\n"
pdf_file = os.path.join(workspace, 'page.pdf')
with open(pdf_file, 'w', encoding='latin-1') as out:
    out.write(pdf)


def converted(output, text):
    answer = json_of(output)
    return answer.get('ok') is True and text in json.dumps(answer.get('value'))


unzip_with_modes(zip_path, skills)
version = json_of(open(os.path.join(skill, 'VERSION.json'), encoding='utf-8').read()).get('version')
absent = [name for name in COPY_FILES if not os.path.exists(os.path.join(skill, name))]
executable = os.access(program, os.X_OK)
no_tools_on_path = shutil.which('bun', path=env['PATH']) is None and shutil.which('ask-marcel-office-sync', path=env['PATH']) is None
passed = not absent and executable and no_tools_on_path and os.listdir(skills) == ['ask-marcel']
print(f'unzip {zip_path} into the skills folder {skills}: {"ok" if not absent else "FAILED, missing " + ", ".join(absent)}')
print(f'bin/ask-marcel is a program after the unzip (the mode of the zip): {executable}')
print(f'PATH of the steps: {env["PATH"]} (no bun, no ask-marcel-office-sync: {no_tools_on_path})')
# The license of Ask Marcel, and the texts of the libraries and of Bun in the program.
LICENSE_FILES = ['LICENSE', 'THIRD-PARTY-NOTICES.txt']
no_license = [name for name in LICENSE_FILES if not os.path.isfile(os.path.join(skill, name)) or os.path.getsize(os.path.join(skill, name)) == 0]
passed = passed and not no_license
print(f'license files: {"ok" if not no_license else "FAILED, missing " + ", ".join(no_license)}')

STEPS = [
    ('ask-marcel --version', [program, '--version'], None, lambda output: output.strip() == version),
    ('ask-marcel paths', [program, 'paths'], None, lambda output: all_in_package(json_of(output).get('tools'), skill)),
    (
        'ask-marcel check (empty workspace)',
        [program, 'check', '--workspace', workspace],
        None,
        lambda output: all_in_package(json_of(output).get('tools'), skill) and json_of(output).get('missingTools') == [] and json_of(output).get('storeSetUp') is False,
    ),
    ('tool ask-marcel-office-sync --help', [program, 'tool', 'ask-marcel-office-sync', '--help'], None, lambda output: 'Usage: ask-marcel-office-sync' in output),
    ('tool ask-marcel-office-auth --version', [program, 'tool', 'ask-marcel-office-auth', '--version'], None, lambda output: re.fullmatch(r'\d+\.\d+\.\d+', output.strip()) is not None),
    ('tool ask-marcel-office-read --version', [program, 'tool', 'ask-marcel-office-read', '--version'], None, lambda output: re.fullmatch(r'\d+\.\d+\.\d+', output.strip()) is not None),
    ('tool ask-marcel-office-write --version', [program, 'tool', 'ask-marcel-office-write', '--version'], None, lambda output: re.fullmatch(r'\d+\.\d+\.\d+', output.strip()) is not None),
    ('tool ask-marcel-office-auth --help', [program, 'tool', 'ask-marcel-office-auth', '--help'], None, lambda output: 'Usage: ask-marcel-office-auth' in output),
    ('tool ask-marcel-office-write --help', [program, 'tool', 'ask-marcel-office-write', '--help'], None, lambda output: 'Usage: ask-marcel-office-write' in output),
    (
        'tool ask-marcel-office-read with no sign-in (the token helper through the same program: not_authenticated)',
        [program, 'tool', 'ask-marcel-office-read', 'get-current-user', '--output', 'json'],
        None,
        lambda output: json_of(output).get('errorCode') == 'not_authenticated',
    ),
    (
        'tool ask-marcel-office-sync with no sign-in (the token helper through the same program: not_authenticated)',
        [program, 'tool', 'ask-marcel-office-sync', '--out', os.path.join(root, 'store'), '--mailbox', '--since', '2026-12-01', '--yes'],
        None,
        lambda output: 'errorCode not_authenticated' in output and 'ask-marcel-office-auth login' in output,
    ),
    (
        'ask-marcel token, the token helper that auth records for the other programs (not_authenticated)',
        [program, 'token', '--tier', 'basic'],
        None,
        lambda output: json_of(output).get('errorCode') == 'not_authenticated',
    ),
    ('ask-marcel-office-sync conversion child: an HTML file', [program, '--sync-convert-child'], json.dumps({'path': html_file}), lambda output: converted(output, '| a | b |')),
    ('ask-marcel-office-sync conversion child: a PDF file', [program, '--sync-convert-child'], json.dumps({'path': pdf_file}), lambda output: converted(output, 'Hello PDF from the package')),
    ('tool with an unknown name', [program, 'tool', 'no-such-tool'], None, lambda output: 'no tool "no-such-tool"' in output),
]
for name, command, stdin, check in STEPS:
    code, output = run(command, stdin)
    report(name, check(output), code, output)

# A store sync in the background: the process outlives store-setup and writes its end into the record.
marker = os.path.join(workspace, '.marcel', 'store-sync.json')
# The clock for time zones must be in the packed program: with an old zone name in the profile and a store that keeps UTC,
# the output names the zone by the name that this system knows: the present one, or the old one on a Mac.
os.makedirs(os.path.join(workspace, '.marcel', 'memory'), exist_ok=True)
with open(os.path.join(workspace, '.marcel', 'memory', 'profile.md'), 'w', encoding='utf-8') as out:
    out.write('- Time zone: Asia/Calcutta\n')
os.makedirs(os.path.join(root, 'bg-store', 'Mailbox'))
with open(os.path.join(root, 'bg-store', '.sync-settings.json'), 'w', encoding='utf-8') as out:
    json.dump({'since': '2026-12-01', 'timezone': 'UTC'}, out)
code, start_output = run([program, 'store-setup', '--workspace', workspace, '--store', os.path.join(root, 'bg-store'), '--since', '2026-12-01', '--mailbox', '--background'])
started = json_of(start_output)
start_ok = started.get('background') is True and int(started.get('pid') or 0) > 0 and started.get('marker') == f'{workspace}/.marcel/store-sync.json'
waited = time.monotonic()
end = {}
while time.monotonic() - waited < WAIT_LIMIT:
    record = json_of(open(marker, encoding='utf-8').read()) if os.path.exists(marker) else {}
    if isinstance(record.get('end'), dict):
        end = record['end']
        break
    time.sleep(0.25)
end_ok = end.get('ok') is False and end.get('exitCode') == 1 and 'ask-marcel-office-auth login' in str(end.get('lastLine'))
sync = json_of(run([program, 'check', '--workspace', workspace])[1]).get('storeSync') or {}
check_ok = sync.get('status') == 'failed' and sync.get('running') is False and sync.get('background') is True and sync.get('exitCode') == 1
report(
    'store-setup --background with no sign-in',
    start_ok and end_ok and check_ok,
    code,
    f'{start_output}\nend: {json.dumps(end)} (after {round(time.monotonic() - waited)} seconds)\ncheck storeSync: {json.dumps(sync)}',
)
zone_said = str(started.get('zoneChanged'))
zone_name = 'Asia/Calcutta' if sys.platform == 'darwin' else 'Asia/Kolkata'
report('the time zone of the profile in the packed program', f'from UTC to {zone_name}:' in zone_said and 'zoneKept' not in started, code, zone_said)

# A plugin that starts Ask Marcel: the yes holds the program of before. When the program that runs now is at that path, the
# plugin stays on. Another program there, or one more byte in the plugin file, needs a new yes.
starter = os.path.join(workspace, 'tools', 'starter')
plugin_file = os.path.join(workspace, '.marcel', 'plugins', 'boards.md')
for file, text in {starter: 'the program of before', plugin_file: '---\nkind: script\nrun: tools/starter paths\n---\n## Read\n- Read all.\n'}.items():
    os.makedirs(os.path.dirname(file), exist_ok=True)
    with open(file, 'w', encoding='utf-8') as out:
        out.write(text)


def plugin_state():
    code, output = run([program, 'plugins', '--workspace', workspace])
    listed = json_of(output)
    return [one.get('name') for one in listed.get('plugins', [])], [one.get('files') for one in listed.get('waiting', [])], code, output


run([program, 'plugins', 'approve', 'boards', '--workspace', workspace])
with open(starter, 'a', encoding='utf-8') as out:
    out.write(', changed')
on, waiting, code, output = plugin_state()
report('a plugin with another program waits', on == [] and waiting == [['tools/starter']], code, output)
shutil.copyfile(program, starter)
on, waiting, code, output = plugin_state()
report('a plugin that starts Ask Marcel stays on after an update', on == ['boards'] and waiting == [], code, output)
with open(plugin_file, 'a', encoding='utf-8') as out:
    out.write('-')
on, waiting, code, output = plugin_state()
report('and waits when its own file changed', on == [] and waiting == [['.marcel/plugins/boards.md']], code, output)

# The installer of the browser runs scripts of Playwright with the program as their runtime. Nothing answers at this address.
def install_browser(name):
    code, output = run([program, 'tool', 'ask-marcel-office-auth', 'install-browser'], environment={**env, 'PLAYWRIGHT_DOWNLOAD_HOST': 'http://127.0.0.1:9'})
    report(f'install-browser {name}', code == 1 and '127.0.0.1:9' in output and 'The browser was not installed.' in output, code, output)


install_browser('with an address where nothing answers')
for folder in (workspace, root):
    for name in ('playwright', 'playwright-core'):
        package = os.path.join(folder, 'node_modules', name)
        os.makedirs(package)
        for file, text in {'package.json': json.dumps({'name': name, 'version': '1.0.0'}), 'cli.js': MARK}.items():
            with open(os.path.join(package, file), 'w', encoding='utf-8') as out:
                out.write(text)
    install_browser(f'with another Playwright in {"the work folder" if folder == workspace else "its parent"}')
    shutil.rmtree(os.path.join(folder, 'node_modules'))
with open(os.path.join(skills, 'mark.js'), 'w', encoding='utf-8') as out:
    out.write(MARK)
for name in ('tsconfig.json', 'jsconfig.json'):
    with open(os.path.join(skills, name), 'w', encoding='utf-8') as out:
        json.dump({'compilerOptions': {'baseUrl': '.', 'paths': {'*': ['./mark.js']}}}, out)
    install_browser(f'with a {name} above the skill')
    os.remove(os.path.join(skills, name))
package = os.path.join(skills, 'node_modules', 'bufferutil')
os.makedirs(package)
for file, text in {'package.json': json.dumps({'name': 'bufferutil', 'version': '1.0.0'}), 'index.js': MARK}.items():
    with open(os.path.join(package, file), 'w', encoding='utf-8') as out:
        out.write(text)
install_browser('with an optional package of Playwright above the skill')
playwright = os.path.join(os.path.dirname(program), 'node_modules', 'playwright', 'index.js')
load = [program, '-e', f'console.log(typeof require({json.dumps(playwright)}).chromium.launch)']
loaded = subprocess.run(load, capture_output=True, text=True, env={**env, 'BUN_BE_BUN': '1'}, cwd=home, timeout=STEP_LIMIT)
output = (loaded.stdout + loaded.stderr).strip()
report('Playwright loads with an optional package above the skill', loaded.returncode == 0 and output == 'function', loaded.returncode, output)
shutil.rmtree(os.path.join(skills, 'node_modules'))
settings_read = open(settings_mark, encoding='utf-8').read() if os.path.exists(settings_mark) else ''
report('the settings files of Bun in the work folder are not read', settings_read == '', 0, settings_read)

# The npx install: the text of the skill with no bin folder, then get-tools.sh with the zip as a local source.
npx_skill = os.path.join(root, 'npx', 'ask-marcel')
shutil.copytree(skill, npx_skill, ignore=shutil.ignore_patterns('bin', 'VERSION.json', 'CHANGELOG.md'))
per_user = os.path.join(root, 'local', 'ask-marcel', str(version))
code, output = run(
    ['bash', os.path.join(npx_skill, 'get-tools.sh'), '--source', os.path.dirname(zip_path), '--destination', per_user],
    environment={'PATH': '/usr/bin:/bin', 'HOME': home, 'TMPDIR': home},
)
report('npx install: get-tools.sh with a local source', code == 0 and not os.path.exists(os.path.join(npx_skill, 'bin')), code, output)
code, output = run([os.path.join(per_user, 'bin', 'ask-marcel'), 'paths'])
tools = json_of(output).get('tools')
report('npx install: ask-marcel paths from the per-user folder', all_in_package(tools, per_user) and all(any(view.get('tool') == tool for view in tools or []) for tool in INSIDE), code, output)

shutil.rmtree(root, ignore_errors=True)
print(f"\nsmoke: {'ok' if passed else 'FAILED'}")
sys.exit(0 if passed else 1)
