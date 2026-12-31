(function () {
  'use strict';

  const STORAGE_KEY = 'opEdSkipKey';
  const DEFAULT_CODE = 'KeyS';
  const RESERVED_CODES = new Set(['KeyC', 'KeyF', 'KeyM', 'KeyP', 'KeyX', 'KeyZ']);
  const labelFor = code => /^Key[A-Z]$/.test(code) ? code.slice(3) : 'S';
  const supported = code => /^Key[A-Z]$/.test(code) && !RESERVED_CODES.has(code);
  const pane = document.querySelector('#playerSettings [data-ps-pane="play"]');
  const seekSteps = document.getElementById('psSeekSteps');
  const seekRow = seekSteps?.closest('.ps-row');
  if (!pane || !seekRow || document.getElementById('dinoOpEdShortcutRow')) return;

  const row = document.createElement('div');
  row.id = 'dinoOpEdShortcutRow';
  row.className = 'ps-row ps-speed';
  const copy = document.createElement('span');
  const title = document.createElement('b');
  title.textContent = 'OP/ED 건너뛰기';
  const current = document.createElement('small');
  current.id = 'dinoOpEdShortcutCurrent';
  copy.append(title, current);

  const actions = document.createElement('div');
  actions.className = 'ps-chips';
  const captureButton = document.createElement('button');
  captureButton.type = 'button';
  captureButton.id = 'dinoOpEdShortcutCapture';
  const resetButton = document.createElement('button');
  resetButton.type = 'button';
  resetButton.id = 'dinoOpEdShortcutReset';
  resetButton.textContent = '기본값';
  actions.append(captureButton, resetButton);
  row.append(copy, actions);

  const status = document.createElement('small');
  status.id = 'dinoOpEdShortcutStatus';
  status.className = 'ps-note';
  status.setAttribute('role', 'status');
  status.setAttribute('aria-live', 'polite');
  status.setAttribute('aria-atomic', 'true');
  captureButton.setAttribute('aria-describedby', status.id);
  seekRow.after(row, status);

  let capturing = false;
  function selectedCode() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      return supported(saved) ? saved : DEFAULT_CODE;
    } catch {
      return DEFAULT_CODE;
    }
  }
  function sync() {
    const code = selectedCode();
    current.textContent = '현재 ' + labelFor(code);
    captureButton.textContent = capturing ? '키를 누르세요 · Esc 취소' : '단축키: ' + labelFor(code);
    captureButton.setAttribute('aria-label', capturing ? '단축키 입력 중, Escape로 취소' : 'OP/ED 건너뛰기 단축키 ' + labelFor(code) + ' 변경');
    captureButton.setAttribute('aria-pressed', String(capturing));
  }
  function finish(message) {
    capturing = false;
    sync();
    if (message) status.textContent = message;
  }
  captureButton.addEventListener('click', () => {
    capturing = true;
    sync();
    status.textContent = '다른 기능과 겹치지 않는 문자 키를 누르세요. Escape는 취소합니다.';
  });
  resetButton.addEventListener('click', () => {
    capturing = false;
    try {
      localStorage.removeItem(STORAGE_KEY);
      sync();
      status.textContent = 'OP/ED 단축키를 S로 되돌렸습니다.';
    } catch {
      sync();
      status.textContent = '단축키를 저장하지 못했습니다. 저장 공간을 확인해 주세요.';
    }
  });
  window.addEventListener('keydown', event => {
    if (!capturing) return;
    if (event.code === 'Tab') {
      finish('단축키 변경을 취소했습니다.');
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    if (event.code === 'Escape') {
      finish('단축키 변경을 취소했습니다.');
      return;
    }
    if (event.repeat) return;
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey || !supported(event.code)) {
      status.textContent = 'C, F, M, P, X, Z처럼 다른 플레이어 기능에서 쓰는 키는 선택할 수 없습니다.';
      return;
    }
    try {
      localStorage.setItem(STORAGE_KEY, event.code);
      finish('OP/ED 건너뛰기 단축키를 ' + labelFor(event.code) + '로 저장했습니다.');
    } catch {
      finish('단축키를 저장하지 못했습니다. 저장 공간을 확인해 주세요.');
    }
  }, true);
  document.addEventListener('click', event => {
    if (capturing && !row.contains(event.target)) finish('단축키 변경을 취소했습니다.');
  }, true);
  window.addEventListener('blur', () => {
    if (capturing) finish('창을 벗어나 단축키 변경을 취소했습니다.');
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && capturing) finish('화면을 벗어나 단축키 변경을 취소했습니다.');
  });
  sync();
})();
