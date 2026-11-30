/*

Swear Jar

Listens for "bad words" and keeps tally of who uses them

*/
import _ from 'lodash';
import Discord, { SlashCommandBuilder } from 'discord.js';

import { dataFile, loadJson, saveJson } from '../util.js';

const BAD_WORDS = [
  'elon',
  'musk',
  'elonmusk',

  'comic sans',
];

const REPEAT_THRESHOLD = 5 * 60 * 1000;

const BAD_WORDS_REGEX = new RegExp(
  '\\b(' + _.join(BAD_WORDS, '|') + ')\\b',
  'i',
);

const DB_FILE = dataFile('swear-jar.json');

let swearJar;

const load = () => loadJson(DB_FILE, { entries: [] });

const save = db => saveJson(DB_FILE, db);

const log = (...args) => console.log('swear-jar:', ...args);

const addEntry = async (responder, whoRaw, whatRaw, context) => {
  const who = _.trim(_.toLower(whoRaw));
  const what = _.trim(_.toLower(whatRaw));

  const lastEntry = _.last(_.filter(swearJar.entries, { who, what }));
  if (lastEntry) {
    const when = new Date(lastEntry.when);
    if (Date.now() - when.getTime() < REPEAT_THRESHOLD) {
      log(`${who} said "${what}" but it was recent enough to ignore`);
      return;
    }
  }
  log(`${who} said ${what} and owes a dollar`);
  swearJar.entries.push({
    who,
    what,
    context,
    when: new Date().toJSON(),
  });
  await save(swearJar);
  await responder.reply(`Put a dollar in the swear jar, ${responder.author.username}. "${whatRaw}" is a bad word around here`);

};

const summary = async (responder) => {
  const speakers = _.sortBy(_.groupBy(swearJar.entries, 'who'), _.size);

  const embed = new Discord.EmbedBuilder();
  embed.setTitle('Swear Jar');
  embed.addFields([
    {
      name: 'Offenders',
      // field values must be 1-1024 characters
      value: _.truncate(_.map(speakers, s => `${s[0].who}: $${s.length}`).join('\n'), { length: 1024 }) || 'Nobody yet',
      inline: true,
    },
  ]);

  await responder.reply({ embeds: [ embed ] });
};

export const commands = [{
  command: new SlashCommandBuilder()
    .setName('swearjar')
    .setDescription('Show who owes the swear jar'),
    /*
    .addStringOption(option =>
      option.setName('what')
        .setDescription('Get detailed score for a single bad word')
        .setRequired(false)
    ),
    */
  execute: async (interaction) => {
    log('Received swearJar interaction');
    await summary(interaction);
  },
}];

export default async (client) => {
  swearJar = await load();

  log(`Loaded ${swearJar.entries.length} entries`);

  client.on('messageCreate', async (message) => {
    // ignore bot messages
    if (message.author.bot) {
      return;
    }

    const matches = message.content.match(BAD_WORDS_REGEX);
    if (matches) {
      const badWord = matches[1];
      await addEntry(message, message.author.username, badWord, message.content);
    }
  });
};
