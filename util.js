import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
import _ from 'lodash';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PREFIX = 'churchybot';

// Returns the command text addressed to the bot ("churchybot <cmd>" or "@mention <cmd>"). The command is
// lowercased unless preserveCase is set.
export const getChurchybotCommand = (message, { preserveCase = false } = {}) => {
  let body;
  if (_.startsWith(_.toLower(message.content), PREFIX)) {
    body = _.replace(message.content, new RegExp(PREFIX, 'i'), '');
  } else if (message.mentions.has(message.client.user) && message.mentions.users.size === 1) {
    body = _.replace(message.content, new RegExp(`<@!?${message.client.user.id}>`, 'g'), '');
  }

  body = _.trim(body);

  return preserveCase ? body : _.toLower(body);
};

export const DEVMODE = process.env.NODE_ENV === 'development';

// Directory for persisted JSON state. Defaults to ./data in the repo; set
// CHURCHYBOT_DATA_DIR to point at a mounted volume when running in a container.
export const DATA_DIR = process.env.CHURCHYBOT_DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const dataFile = name => path.join(DATA_DIR, name);

const BACKUP_DIR = path.join(DATA_DIR, 'backups');
const BACKUP_DAYS = 14;

const isMissing = error => error.code === 'ENOENT';

// newest first
const listBackupDirs = async () => {
  try {
    const entries = await fs.promises.readdir(BACKUP_DIR, { withFileTypes: true });
    return _.reverse(_.sortBy(_.map(_.filter(entries, e => e.isDirectory()), 'name')));
  } catch (error) {
    if (isMissing(error)) {
      return [];
    }
    throw error;
  }
};

const readJson = async file => JSON.parse(await fs.promises.readFile(file));

// Loads a JSON data file.
//  - missing file: returns `fallback` (first run)
//  - unreadable/corrupt file: keeps a copy next to it, then restores the newest daily backup that parses
//  - corrupt and no usable backup: throws, so the bot stops rather than overwriting the data with nothing
export const loadJson = async (file, fallback) => {
  const name = path.basename(file);
  try {
    return await readJson(file);
  } catch (error) {
    if (isMissing(error)) {
      console.warn(`data: ${name} does not exist, starting with empty data`);
      return fallback;
    }

    const corruptCopy = `${file}.corrupt`;
    console.error(`data: ${name} could not be read (${error.message}), keeping a copy at ${corruptCopy}`);
    try {
      // never replace an earlier copy: a restart loop must not destroy the evidence or fill the disk
      await fs.promises.copyFile(file, corruptCopy, fs.constants.COPYFILE_EXCL);
    } catch (copyError) {
      if (copyError.code !== 'EEXIST') {
        throw copyError;
      }
    }

    for (const dir of await listBackupDirs()) {
      try {
        const data = await readJson(path.join(BACKUP_DIR, dir, name));
        console.error(`data: restored ${name} from the ${dir} backup`);
        // put the good copy back in place straight away
        await saveJson(file, data);
        return data;
      } catch (backupError) {
        // no usable copy in this backup, try the next oldest
      }
    }

    throw new Error(`${name} is corrupt and no backup could be restored; see ${corruptCopy}`);
  }
};

// one write at a time per file
const writeQueues = new Map();

// Saves a JSON data file atomically (temp file + rename) so a crash mid-write cannot truncate it
export const saveJson = (file, data, { pretty = false } = {}) => {
  // serialize now so the saved state is the state at the time of the call
  const contents = JSON.stringify(data, null, pretty ? 2 : undefined);
  const write = async () => {
    const tmpFile = `${file}.tmp`;
    await fs.promises.writeFile(tmpFile, contents);
    await fs.promises.rename(tmpFile, file);
  };
  const queued = (writeQueues.get(file) || Promise.resolve()).then(write, write);
  writeQueues.set(file, queued);
  return queued;
};

// Resolves once every queued save has finished (used on shutdown)
export const flushSaves = () => Promise.allSettled([...writeQueues.values()]);

// Copies every valid JSON data file to backups/YYYY-MM-DD (once per day) and prunes old backups
export const backupData = async () => {
  const today = new Date().toJSON().slice(0, 10);
  const target = path.join(BACKUP_DIR, today);
  if (fs.existsSync(target)) {
    return;
  }

  await flushSaves();

  const files = _.filter(await fs.promises.readdir(DATA_DIR), name => _.endsWith(name, '.json'));
  const tmpTarget = `${target}.tmp`;
  await fs.promises.rm(tmpTarget, { recursive: true, force: true });
  await fs.promises.mkdir(tmpTarget, { recursive: true });
  let copied = 0;
  for (const name of files) {
    try {
      // only back up files that parse, so a corrupt file never replaces a good backup
      const contents = await fs.promises.readFile(path.join(DATA_DIR, name));
      JSON.parse(contents);
      await fs.promises.writeFile(path.join(tmpTarget, name), contents);
      copied += 1;
    } catch (error) {
      console.error(`data: not backing up ${name}: ${error.message}`);
    }
  }
  await fs.promises.rename(tmpTarget, target);
  console.log(`data: backed up ${copied} files to ${target}`);

  const dated = _.filter(await listBackupDirs(), dir => /^\d{4}-\d{2}-\d{2}$/.test(dir));
  for (const dir of _.drop(dated, BACKUP_DAYS)) {
    await fs.promises.rm(path.join(BACKUP_DIR, dir), { recursive: true, force: true });
    console.log(`data: removed old backup ${dir}`);
  }
};
