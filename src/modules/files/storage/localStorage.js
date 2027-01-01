const fs = require('fs');
const path = require('path');
const { AppError } = require('../../../utils/errors');

function createLocalStorageDriver(rootDir) {
  const resolvedRoot = path.resolve(rootDir);

  function resolveSafePath(storageKey) {
    if (!storageKey || typeof storageKey !== 'string' || !/^[0-9a-f-]{36}(?:\.[a-z0-9]{1,8})?$/i.test(storageKey)) {
      throw new AppError(400, 'Invalid storage key');
    }
    const target = path.resolve(resolvedRoot, storageKey);
    if (!target.startsWith(resolvedRoot + path.sep)) {
      throw new AppError(400, 'Invalid storage path');
    }
    return target;
  }

  return {
    name: 'local',
    getRootDir() {
      return resolvedRoot;
    },
    async put(storageKey, buffer) {
      fs.mkdirSync(resolvedRoot, { recursive: true });
      const target = resolveSafePath(storageKey);
      fs.writeFileSync(target, buffer, { flag: 'wx' });
    },
    async putFromTempFile(storageKey, tempFilePath) {
      fs.mkdirSync(resolvedRoot, { recursive: true });
      const resolvedTemp = path.resolve(tempFilePath);
      if (!resolvedTemp.startsWith(resolvedRoot + path.sep)) {
        throw new AppError(400, 'Invalid temporary storage path');
      }
      const target = resolveSafePath(storageKey);
      try {
        fs.renameSync(resolvedTemp, target);
      } catch (err) {
        if (err && err.code === 'EXDEV') {
          fs.copyFileSync(resolvedTemp, target);
          fs.unlinkSync(resolvedTemp);
        } else {
          throw err;
        }
      }
    },
    async get(storageKey) {
      const target = resolveSafePath(storageKey);
      if (!fs.existsSync(target)) {
        throw new AppError(404, 'Stored file payload not found');
      }
      return fs.readFileSync(target);
    },
    async stat(storageKey) {
      const target = resolveSafePath(storageKey);
      if (!fs.existsSync(target)) {
        throw new AppError(404, 'Stored file payload not found');
      }
      return fs.statSync(target);
    },
    createReadStream(storageKey, options = {}) {
      const target = resolveSafePath(storageKey);
      if (!fs.existsSync(target)) {
        throw new AppError(404, 'Stored file payload not found');
      }
      return fs.createReadStream(target, options);
    },
    async delete(storageKey) {
      const target = resolveSafePath(storageKey);
      if (fs.existsSync(target)) {
        fs.unlinkSync(target);
      }
    },
  };
}

module.exports = { createLocalStorageDriver };
