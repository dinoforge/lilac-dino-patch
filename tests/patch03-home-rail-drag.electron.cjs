'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const OFFICIAL_ASAR_SHA256 = '863C005D760F3EFBB7FFF48DCEA493D62844D360063CA0EA9AFE20D197E975A2';
if (!process.versions.electron) {
  const crypto = require('node:crypto');
  const { spawnSync } = require('node:child_process');
  const asar = require('@electron/asar');
  const { applyCandidate, RUNTIME_DESTINATION } = require('../patches/patch03/modules/home-rail-drag.candidate.cjs');
  const officialAsarPath = path.resolve(process.env.DINO_HOME_RAIL_OFFICIAL_ASAR || '');
  assert.ok(process.env.DINO_HOME_RAIL_OFFICIAL_ASAR, 'verified official app.asar path is required');
  assert.ok(process.env.DINO_HOME_RAIL_TEMP_ROOT, 'isolated Electron temp root is required');
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(officialAsarPath)).digest('hex').toUpperCase(),
    OFFICIAL_ASAR_SHA256, 'the official v0.5.68 source fixture keeps its independently verified SHA-256');

  const runtimeSource = fs.readFileSync(path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'home-rail-drag.js'), 'utf8');
  const sourceFiles = new Map([
    ['src/app.js', asar.extractFile(officialAsarPath, 'src/app.js').toString('utf8')],
    ['src/index.html', asar.extractFile(officialAsarPath, 'src/index.html').toString('utf8')],
  ]);
  const candidateFiles = applyCandidate(sourceFiles, runtimeSource);
  assert.equal(sourceFiles.has(RUNTIME_DESTINATION), false, 'candidate preparation does not mutate the official source map');
  assert.ok(candidateFiles.get('src/app.js').includes('dinoHomeRailDrag.registerCard(el, cancelHomeHover)'));
  assert.ok(candidateFiles.get('src/index.html').includes('<script src="' + RUNTIME_DESTINATION.slice(4) + '"></script>'));
  assert.equal(candidateFiles.get(RUNTIME_DESTINATION), runtimeSource);
  console.log('HOME_RAIL_CANDIDATE_PREFLIGHT=PASS sha256=' + OFFICIAL_ASAR_SHA256);

  const electronCli = path.join(__dirname, '..', 'node_modules', 'electron', 'cli.js');
  const result = spawnSync(process.execPath, [electronCli, __filename], {
    cwd: path.join(__dirname, '..'),
    env: { ...process.env, DINO_HOME_RAIL_CANDIDATE_PREFLIGHT: 'pass' },
    stdio: 'inherit',
    timeout: 120000,
  });
  if (result.error) throw result.error;
  process.exit(result.status ?? 1);
}

assert.equal(process.env.DINO_HOME_RAIL_CANDIDATE_PREFLIGHT, 'pass', 'the official ASAR candidate preflight must pass first');
const { app, BrowserWindow } = require('electron');
const tempRoot = path.resolve(process.env.DINO_HOME_RAIL_TEMP_ROOT || '');
const runtimeSource = fs.readFileSync(path.join(__dirname, '..', 'patches', 'patch03', 'modules', 'home-rail-drag.js'), 'utf8');

for (const name of ['appData', 'userData', 'sessionData', 'temp', 'logs', 'crashDumps', 'cache']) {
  fs.mkdirSync(path.join(tempRoot, name), { recursive: true });
}
app.setPath('appData', path.join(tempRoot, 'appData'));
app.setPath('userData', path.join(tempRoot, 'userData'));
app.setPath('sessionData', path.join(tempRoot, 'sessionData'));
app.setPath('temp', path.join(tempRoot, 'temp'));
app.setPath('logs', path.join(tempRoot, 'logs'));
app.setPath('crashDumps', path.join(tempRoot, 'crashDumps'));
app.commandLine.appendSwitch('user-data-dir', path.join(tempRoot, 'userData'));
app.commandLine.appendSwitch('disk-cache-dir', path.join(tempRoot, 'cache'));
app.commandLine.appendSwitch('crash-dumps-dir', path.join(tempRoot, 'crashDumps'));
app.disableHardwareAcceleration();

async function run() {
  await app.whenReady();
  const window = new BrowserWindow({
    show: false,
    width: 480,
    height: 320,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  await window.loadURL('data:text/html;charset=utf-8,%3C!doctype%20html%3E%3Cmeta%20charset%3Dutf-8%3E%3Cbody%3E');
  await window.webContents.executeJavaScript(runtimeSource);
  const result = await window.webContents.executeJavaScript(`(() => {
    const pass = [];
    const check = (name, condition) => {
      if (!condition) throw new Error('ELECTRON_CHECK_FAILED: ' + name);
      pass.push(name);
    };
    const rail = document.createElement('div');
    rail.className = 'poster-rail';
    Object.assign(rail.style, {
      width: '160px', height: '90px', display: 'flex',
      overflowX: 'auto', overflowY: 'hidden', scrollBehavior: 'smooth'
    });
    const cards = Array.from({ length: 3 }, (_, index) => {
      const card = document.createElement('div');
      card.className = 'anime-card';
      card.textContent = '합성 작품 ' + (index + 1);
      Object.assign(card.style, { flex: '0 0 150px', width: '150px', height: '80px' });
      rail.append(card);
      return card;
    });
    const outside = document.createElement('div');
    outside.id = 'outside-rail';
    outside.style.cssText = 'width:180px;height:40px';
    document.body.append(rail, outside);
    let cardClicks = 0, hoverCancels = 0;
    for (const card of cards) {
      card.addEventListener('click', () => cardClicks++);
      window.__dinoPatch03HomeRailDrag.registerCard(card, () => hoverCancels++);
    }
    check('overflow rail is rendered', rail.scrollWidth > rail.clientWidth);

    let pointerId = 0;
    const drag = (releaseTarget, type = 'mouse') => {
      const id = ++pointerId, startX = 140, startY = 30;
      cards[0].dispatchEvent(new PointerEvent('pointerdown', {
        bubbles: true, cancelable: true, pointerId: id, pointerType: type,
        isPrimary: true, button: 0, clientX: startX, clientY: startY
      }));
      const move = new PointerEvent('pointermove', {
        bubbles: true, cancelable: true, pointerId: id, pointerType: type,
        isPrimary: true, button: 0, clientX: startX - 40, clientY: startY
      });
      document.dispatchEvent(move);
      releaseTarget.dispatchEvent(new PointerEvent('pointerup', {
        bubbles: true, cancelable: true, pointerId: id, pointerType: type,
        isPrimary: true, button: 0, clientX: startX - 40, clientY: startY
      }));
      return move;
    };
    const click = (target, detail = 1) => {
      const event = new MouseEvent('click', { bubbles: true, cancelable: true, detail });
      target.dispatchEvent(event);
      return event;
    };
    const ordinaryClick = click(cards[2]);
    check('ordinary card click remains available without a drag', !ordinaryClick.defaultPrevented && cardClicks === 1);

    const insideMove = drag(cards[0]);
    check('mouse drag prevents selection and scrolls only the rail', insideMove.defaultPrevented && rail.scrollLeft > 0);
    const insideClick = click(cards[0]);
    check('same-rail release suppresses its synthetic post-drag click', insideClick.defaultPrevented);
    check('drag start cancels only the current card hover work', hoverCancels === 1);

    drag(outside);
    const outsideReleaseClick = click(cards[1]);
    check('outside release preserves the next deliberate card click', !outsideReleaseClick.defaultPrevented && cardClicks === 2);

    drag(cards[0]);
    check('rapid drag one suppresses its post-drag click', click(cards[0]).defaultPrevented);
    drag(cards[0]);
    check('rapid drag two starts cleanly and suppresses only its own click', click(cards[0]).defaultPrevented);

    cards[0].dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId: ++pointerId, pointerType: 'mouse',
      isPrimary: true, button: 0, clientX: 140, clientY: 30
    }));
    const vertical = new PointerEvent('pointermove', {
      bubbles: true, cancelable: true, pointerId, pointerType: 'mouse', isPrimary: true,
      button: 0, clientX: 141, clientY: 60
    });
    document.dispatchEvent(vertical);
    check('vertical page motion is not captured as a rail drag', !vertical.defaultPrevented);
    check('vertical gesture leaves card selection available', !click(cards[1]).defaultPrevented);

    const mousePointerMove = drag(cards[0], 'mouse');
    check('mouse pointer input uses the drag path', mousePointerMove.defaultPrevented);
    const keyboardClick = click(cards[1], 0);
    check('keyboard-generated click remains available', !keyboardClick.defaultPrevented && cardClicks === 4);
    check('a later physical click still suppresses only the pending drag click', click(cards[1]).defaultPrevented);

    document.documentElement.style.userSelect = 'text';
    cards[0].dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId: ++pointerId, pointerType: 'mouse',
      isPrimary: true, button: 0, clientX: 140, clientY: 30
    }));
    document.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, cancelable: true, pointerId, pointerType: 'mouse', isPrimary: true,
      button: 0, clientX: 100, clientY: 30
    }));
    window.dispatchEvent(new Event('blur'));
    check('focus loss restores document selection style', document.documentElement.style.userSelect === 'text');
    check('focus loss restores rail scrolling style', rail.style.scrollBehavior === 'smooth');
    check('focus loss does not arm click suppression', !click(cards[2]).defaultPrevented);

    document.documentElement.style.userSelect = 'text';
    cards[0].dispatchEvent(new PointerEvent('pointerdown', {
      bubbles: true, cancelable: true, pointerId: ++pointerId, pointerType: 'mouse',
      isPrimary: true, button: 0, clientX: 140, clientY: 30
    }));
    document.dispatchEvent(new PointerEvent('pointermove', {
      bubbles: true, cancelable: true, pointerId, pointerType: 'mouse', isPrimary: true,
      button: 0, clientX: 100, clientY: 30
    }));
    document.dispatchEvent(new PointerEvent('pointercancel', {
      bubbles: true, cancelable: true, pointerId, pointerType: 'mouse', isPrimary: true,
      button: 0, clientX: 100, clientY: 30
    }));
    check('pointer cancellation restores document selection style', document.documentElement.style.userSelect === 'text');
    check('pointer cancellation restores rail scrolling style', rail.style.scrollBehavior === 'smooth');
    check('pointer cancellation does not arm click suppression', !click(cards[2]).defaultPrevented);
    return { pass, cardClicks, hoverCancels, scrollLeft: rail.scrollLeft, railWidth: rail.clientWidth };
  })()`);
  assert.equal(result.pass.length, 19, JSON.stringify(result));
  console.log('HOME_RAIL_ELECTRON=' + JSON.stringify(result));
  window.destroy();
  app.exit(0);
}

run().catch(error => {
  console.error(error?.stack || error);
  app.exit(1);
});
