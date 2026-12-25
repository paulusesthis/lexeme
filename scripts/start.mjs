// `npm start`: install whatever is missing, then run the backend and the web terminal together.
// Uses only what ships with Node, because it runs before anything is installed.
import { spawn, spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { connect } from 'node:net'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const ROOT = resolve(fileURLToPath(import.meta.url), '../..')
const BACKEND = join(ROOT, 'backend')
const API_PORT = 8000
const WEB_PORT = 5173
const WINDOWS = process.platform === 'win32'

const say = (text) => console.log(`\n${text}`)
const fail = (text) => {
  console.error(`\n${text}`)
  process.exit(1)
}

/** Run a command to the end, showing its output. */
function run(command, args, options = {}) {
  return spawnSync(command, args, { cwd: ROOT, stdio: 'inherit', ...options }).status === 0
}

function portInUse(port) {
  const tryHost = (host) =>
    new Promise((done) => {
      const socket = connect({ port, host, timeout: 1000 })
      const finish = (used) => {
        socket.destroy()
        done(used)
      }
      socket.on('connect', () => finish(true)).on('error', () => finish(false)).on('timeout', () => finish(false))
    })
  return Promise.all(['127.0.0.1', '::1'].map(tryHost)).then((found) => found.includes(true))
}

// ---------------------------------------------------------------- Python

/** Minor versions with ready-made packages. The signing library has none for 3.14 on Windows. */
const MINORS = WINDOWS ? [12, 13, 11] : [12, 13, 11, 14]

function runsLexeme(command, args = []) {
  const found = spawnSync(command, [...args, '-c', 'import sys; print(*sys.version_info[:2])'], { encoding: 'utf8' })
  const [major, minor] = (found.stdout ?? '').trim().split(' ').map(Number)
  return found.status === 0 && major === 3 && MINORS.includes(minor)
}

function findPython() {
  const named = MINORS.map((minor) => (WINDOWS ? ['py', [`-3.${minor}`]] : [`python3.${minor}`, []]))
  return [...named, ['python3', []], ['python', []]].find(([command, args]) => runsLexeme(command, args))
}

const pythonIn = (venv) => join(venv, WINDOWS ? 'Scripts/python.exe' : 'bin/python')

/** The Python of an environment with Lexeme installed, making one if there is none. */
function prepareBackend() {
  const usable = ['.venv', '.venv312', '.venv-lexeme']
    .map((name) => join(BACKEND, name))
    .filter((venv) => existsSync(pythonIn(venv)) && runsLexeme(pythonIn(venv)))
  const installed = (venv) =>
    spawnSync(pythonIn(venv), ['-c', 'import taoroute.cli, substrateinterface'], { cwd: ROOT }).status === 0

  // Set after each install here, so a changed package list is noticed after a git pull.
  const wanted = createHash('sha256').update(readFileSync(join(BACKEND, 'pyproject.toml'))).digest('hex')
  const stamp = (venv) => join(venv, '.lexeme-installed')
  const current = (venv) => !existsSync(stamp(venv)) || readFileSync(stamp(venv), 'utf8') === wanted

  let venv = usable.find(installed) ?? usable[0]
  if (venv && installed(venv) && current(venv)) return pythonIn(venv)

  if (!venv) {
    const python = findPython()
    if (!python) fail('Lexeme needs Python 3.11, 3.12 or 3.13. Install one from https://www.python.org/downloads/ and run npm start again.')
    // Leave an environment made with another Python version alone.
    venv = join(BACKEND, existsSync(join(BACKEND, '.venv')) ? '.venv-lexeme' : '.venv')
    say('Creating a Python environment')
    if (!run(python[0], [...python[1], '-m', 'venv', venv])) {
      fail('Could not create the Python environment. On Debian or Ubuntu, run: sudo apt install python3-venv')
    }
  }
  say('Installing the backend. This takes about a minute.')
  if (!run(pythonIn(venv), ['-m', 'pip', 'install', '-q', '--disable-pip-version-check', '-e', BACKEND])) {
    fail('Could not install the backend. The reason is above. Fix it and run npm start again.')
  }
  writeFileSync(stamp(venv), wanted)
  return pythonIn(venv)
}

// ---------------------------------------------------------------- Web terminal

function prepareWeb() {
  const done = join(ROOT, 'node_modules/.package-lock.json')
  if (existsSync(done) && statSync(done).mtimeMs >= statSync(join(ROOT, 'package-lock.json')).mtimeMs) return
  say('Installing the web terminal')
  const args = ['install', '--no-audit', '--no-fund']
  const npm = process.env.npm_execpath
  const ok = npm ? run(process.execPath, [npm, ...args]) : run('npm', args, { shell: true })
  if (!ok) fail('Could not install the web terminal. The reason is above. Fix it and run npm start again.')
}

// ---------------------------------------------------------------- Start both

const [major, minor] = process.versions.node.split('.').map(Number)
if (!((major === 20 && minor >= 19) || (major === 22 && minor >= 12) || major > 22)) {
  fail(`Lexeme needs Node.js 20.19+ or 22.12+. You have ${process.versions.node}. Get it from https://nodejs.org`)
}
if (await portInUse(WEB_PORT)) {
  fail(`Port ${WEB_PORT} is already in use. If that is Lexeme, open http://localhost:${WEB_PORT}. If not, close it and run npm start again.`)
}

let backend = null
if (await portInUse(API_PORT)) {
  const health = await fetch(`http://127.0.0.1:${API_PORT}/api/health`, { signal: AbortSignal.timeout(20_000) })
    .then((reply) => reply.json())
    .catch(() => null)
  if (!health || !('currentBlock' in health)) fail(`Port ${API_PORT} is already in use by another program. Close it and run npm start again.`)
  say('Using the Lexeme backend that is already running.')
  prepareWeb()
} else {
  const python = prepareBackend()
  prepareWeb()
  say('Starting the backend')
  // Shares this terminal, so it can ask for the wallet passphrase.
  backend = spawn(python, ['-m', 'taoroute', 'serve', '--port', String(API_PORT), '--no-access-log'], { cwd: BACKEND, stdio: 'inherit' })
  let stopped = false
  backend.once('exit', () => (stopped = true))
  while (!stopped && !(await portInUse(API_PORT))) await new Promise((r) => setTimeout(r, 300))
  if (stopped) fail('The backend did not start. The reason is above.')
}

const web = spawn(process.execPath, [join(ROOT, 'node_modules/vite/bin/vite.js'), '--port', String(WEB_PORT), '--strictPort'], {
  cwd: ROOT,
  stdio: ['ignore', 'inherit', 'inherit'],
})
let stopping = false
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP']) {
  process.on(signal, () => {
    stopping = true
    web.kill(signal)
    // Ctrl+C reaches the backend by itself. Let it finish the slice it is sending.
    if (signal !== 'SIGINT') backend?.kill(signal)
  })
}
web.once('exit', () => {
  if (backend && !stopping) say('The web terminal stopped, but the backend is still running your orders. Press Ctrl+C to stop it.')
})
backend?.once('exit', (code) => {
  web.kill()
  process.exitCode = stopping ? 0 : (code ?? 1)
})

let webStopped = false
web.once('exit', () => (webStopped = true))
while (!webStopped && !(await portInUse(WEB_PORT))) await new Promise((r) => setTimeout(r, 200))
if (!webStopped) say(`Lexeme is ready at http://localhost:${WEB_PORT}\nOrders run while this window is open. Press Ctrl+C to stop.`)
