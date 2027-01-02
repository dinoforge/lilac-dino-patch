// Bound archive allocations before @electron/asar or Electron opens the package.
const fs = 'electron' in process.versions ? require('original-fs') : require('node:fs');
const path = require('node:path');
const asar = require('@electron/asar');
const MAX_HEADER_BYTES = 16 * 1024 * 1024;

function verifyPhase1AsarInput(archive, repo, files) {
  const fd = fs.openSync(archive, 'r');
  let archiveBytes, headerBytes;
  try {
    archiveBytes = fs.fstatSync(fd).size;
    const prefix = Buffer.alloc(8);
    if (fs.readSync(fd, prefix, 0, prefix.length, 0) !== prefix.length || prefix.readUInt32LE(0) !== 4) {
      throw new Error('Invalid Phase 1 ASAR size header');
    }
    headerBytes = prefix.readUInt32LE(4);
    if (headerBytes < 8 || headerBytes > MAX_HEADER_BYTES || headerBytes > archiveBytes - prefix.length) {
      throw new Error(`Invalid Phase 1 ASAR header length: ${headerBytes}`);
    }
  } finally {
    fs.closeSync(fd);
  }
  for (const file of files) {
    const entryPath = file.split('/').join(path.sep);
    const sourcePath = path.join(repo, entryPath);
    const expectedSize = fs.statSync(sourcePath).size;
    const entry = asar.statFile(archive, entryPath, false);
    if (entry.link || entry.files || entry.unpacked || entry.size !== expectedSize) {
      throw new Error(`Phase 1 ASAR entry size or type differs from source: ${file}`);
    }
    const offset = Number(entry.offset);
    if (!Number.isSafeInteger(offset) || offset < 0 || offset + expectedSize > archiveBytes - 8 - headerBytes) {
      throw new Error(`Phase 1 ASAR entry is outside the archive: ${file}`);
    }
    if (!asar.extractFile(archive, entryPath, false).equals(fs.readFileSync(sourcePath))) {
      throw new Error(`Phase 1 ASAR entry content differs from source: ${file}`);
    }
  }
}

module.exports = { verifyPhase1AsarInput };
