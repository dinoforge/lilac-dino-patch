'use strict';

function splitAssFields(line, count) {
  const values = [];
  let start = 0;
  for (let index = 0; index < count - 1; index++) {
    const comma = line.indexOf(',', start);
    if (comma < 0) return null;
    values.push(line.slice(start, comma));
    start = comma + 1;
  }
  values.push(line.slice(start));
  return values;
}

function assColourFromHex(value) {
  const match = /^#?([0-9a-f]{6})$/i.exec(String(value || '').trim());
  if (!match) return null;
  const hex = match[1].toUpperCase();
  return `&H00${hex.slice(4, 6)}${hex.slice(2, 4)}${hex.slice(0, 2)}`;
}

function stylePlainAssDialogue(source, preferences = {}) {
  const text = String(source ?? ''), newline = text.includes('\r\n') ? '\r\n' : '\n';
  const lines = text.split(/\r?\n/);
  let section = '', styleFormat = null, eventFormat = null, defaultStyle = null, hasPatchStyle = false;
  const styleLines = new Map(), dialogueLines = [];
  for (let index = 0; index < lines.length; index++) {
    const line = lines[index], header = /^\s*\[([^\]]+)\]\s*$/i.exec(line);
    if (header) { section = header[1].trim().toLowerCase(); continue; }
    const format = /^\s*Format\s*:\s*(.*?)\s*$/i.exec(line);
    if (format && /styles?$/.test(section)) styleFormat = format[1].split(',').map(value => value.trim().toLowerCase());
    if (format && section === 'events') eventFormat = format[1].split(',').map(value => value.trim().toLowerCase());
    if (/styles?$/.test(section) && /^\s*Style\s*:/i.test(line) && styleFormat?.length) {
      const fields = splitAssFields(line.replace(/^\s*Style\s*:\s*/i, ''), styleFormat.length);
      if (!fields) continue;
      const nameIndex = styleFormat.indexOf('name'), name = fields[nameIndex]?.trim().toLowerCase();
      if (name === 'default') defaultStyle = { index, fields };
      if (name === 'dinopatchplain') hasPatchStyle = true;
      if (name) styleLines.set(name, index);
    }
    if (section === 'events' && /^\s*Dialogue\s*:/i.test(line) && eventFormat?.length) {
      const fields = splitAssFields(line.replace(/^\s*Dialogue\s*:\s*/i, ''), eventFormat.length);
      if (fields) dialogueLines.push({ index, fields });
    }
  }
  if (!defaultStyle || hasPatchStyle || !styleFormat?.length || !eventFormat?.length) return { text, changed: 0, skipped: true };
  const styleNameIndex = styleFormat.indexOf('name'), fontNameIndex = styleFormat.indexOf('fontname'), fontSizeIndex = styleFormat.indexOf('fontsize');
  const boldIndex = styleFormat.indexOf('bold'), primaryIndex = styleFormat.indexOf('primarycolour');
  const outlineColorIndex = styleFormat.indexOf('outlinecolour'), outlineIndex = styleFormat.indexOf('outline');
  const shadowIndex = styleFormat.indexOf('shadow'), marginVIndex = styleFormat.indexOf('marginv');
  if ([styleNameIndex, fontSizeIndex].some(index => index < 0)) return { text, changed: 0, skipped: true };
  const safeScale = Math.max(50, Math.min(180, Number(preferences.size) || 100)) / 100;
  const safeOutline = Math.max(0, Math.min(6, Number(preferences.outline ?? 2)));
  const safeShadow = Math.max(0, Math.min(6, Number(preferences.shadow ?? 1)));
  const cloned = [...defaultStyle.fields];
  cloned[styleNameIndex] = 'DinoPatchPlain';
  const fontName = String(preferences.fontName || '').trim();
  if (fontNameIndex >= 0 && /^[\p{L}\p{N} ._-]{1,128}$/u.test(fontName)) cloned[fontNameIndex] = fontName;
  const baseSize = Number(cloned[fontSizeIndex]);
  if (!Number.isFinite(baseSize) || baseSize <= 0 || baseSize > 300) return { text, changed: 0, skipped: true };
  cloned[fontSizeIndex] = String(Math.round(baseSize * safeScale * 10) / 10);
  if (boldIndex >= 0) cloned[boldIndex] = preferences.bold === false ? '0' : '-1';
  if (outlineIndex >= 0) cloned[outlineIndex] = String(safeOutline);
  if (shadowIndex >= 0) cloned[shadowIndex] = String(safeShadow);
  if (preferences.preserveFileColor === false) {
    if (primaryIndex >= 0) cloned[primaryIndex] = assColourFromHex(preferences.color) || '&H00FFFFFF';
    if (outlineColorIndex >= 0) cloned[outlineColorIndex] = '&H00000000';
  }
  if (marginVIndex >= 0) {
    const playResY = Number(lines.find(line => /^\s*PlayResY\s*:/i.test(line))?.split(':').slice(1).join(':').trim());
    const baseline = Math.max(55, Math.min(97, 100 - (Number(preferences.position) || 12))) - 22 / 720 * 100;
    if (Number.isFinite(playResY) && playResY >= 100 && playResY <= 20000) cloned[marginVIndex] = String(Math.max(0, Math.round(playResY * (100 - baseline) / 100)));
  }
  const layerIndex = eventFormat.indexOf('layer'), styleIndex = eventFormat.indexOf('style');
  const nameIndex = eventFormat.indexOf('name'), effectIndex = eventFormat.indexOf('effect'), textIndex = eventFormat.indexOf('text');
  if ([styleIndex, effectIndex, textIndex].some(index => index < 0)) return { text, changed: 0, skipped: true };
  let changed = 0;
  for (const event of dialogueLines) {
    const fields = event.fields, originalStyle = fields[styleIndex]?.trim().toLowerCase(), body = fields[textIndex] || '';
    if (originalStyle !== 'default' || fields[effectIndex]?.trim() || (nameIndex >= 0 && fields[nameIndex]?.trim()) ||
        (layerIndex >= 0 && Number(fields[layerIndex]) !== 0)) continue;
    // Any ASS override, karaoke/drawing command, or explicit line-placement control makes the event special.
    if (/\{\\[^}]*\}|\\(?:k|kf|ko|pos|move|org|frx|fry|frz|clip|iclip|fad|fade|t|p)\b/i.test(body)) continue;
    fields[styleIndex] = 'DinoPatchPlain';
    lines[event.index] = `${lines[event.index].replace(/^(\s*Dialogue\s*:\s*).*$/i, '$1')}${fields.join(',')}`;
    changed++;
  }
  if (!changed) return { text, changed: 0, skipped: true };
  let defaultLineIndex = defaultStyle.index;
  const defaultLine = lines[defaultLineIndex];
  const insertAt = defaultLineIndex + 1;
  lines.splice(insertAt, 0, defaultLine.replace(/^(\s*Style\s*:\s*).*$/i, `$1${cloned.join(',')}`));
  return { text: lines.join(newline), changed, skipped: false };
}

module.exports = { stylePlainAssDialogue, assColourFromHex };
