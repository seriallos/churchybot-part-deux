import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'node:url';
import _ from 'lodash';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const PREFIX = 'churchybot';

export const getChurchybotCommand = message => {
  let body;
  if (_.startsWith(_.toLower(message.content), PREFIX)) {
    body = _.replace(message.content, new RegExp(PREFIX, 'i'), '');
  } else if (message.mentions.has(message.client.user) && message.mentions.users.size === 1) {
    body = _.replace(message.content, new RegExp(`<@!?${message.client.user.id}>`, 'g'), '');
  }

  body = _.toLower(_.trim(body));

  return body;
};

export const DEVMODE = process.env.NODE_ENV === 'development';

// Directory for persisted JSON state. Defaults to ./data in the repo; set
// CHURCHYBOT_DATA_DIR to point at a mounted volume when running in a container.
export const DATA_DIR = process.env.CHURCHYBOT_DATA_DIR || path.join(__dirname, 'data');
fs.mkdirSync(DATA_DIR, { recursive: true });

export const dataFile = name => path.join(DATA_DIR, name);
