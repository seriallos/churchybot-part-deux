import { Events, MessageFlags, RESTJSONErrorCodes, SlashCommandBuilder } from 'discord.js';

import _ from 'lodash';
import { add, formatRelative } from 'date-fns';
import * as chrono from 'chrono-node';

import { getChurchybotCommand, dataFile, loadJson, saveJson } from '../util.js';

// how often to check to see if a reminder should be announced
const CHECK_INTERVAL = 5 * 1000;

const REMINDER_DB = dataFile('remind.json');

let nextId = 1;
let reminders = [];

const load = () => loadJson(REMINDER_DB, []);

const save = reminders => saveJson(REMINDER_DB, reminders, { pretty: true });

const timeframeToDuration = {
  year: 'years',
  years: 'years',
  month: 'months',
  months: 'months',
  week: 'weeks',
  weeks: 'weeks',
  day: 'days',
  days: 'days',
  hour: 'hours',
  hours: 'hours',
  minute: 'minutes',
  minutes: 'minutes',
  // just for testing
  second: 'seconds',
  seconds: 'seconds',
};

function timeDifference(current, previous) {
  var msPerMinute = 60 * 1000;
  var msPerHour = msPerMinute * 60;
  var msPerDay = msPerHour * 24;
  var msPerMonth = msPerDay * 30;
  var msPerYear = msPerDay * 365;

  var elapsed = current - previous;

  if (elapsed < msPerMinute) {
    return Math.round(elapsed/1000) + ' seconds ago';
  }

  else if (elapsed < msPerHour) {
    return Math.round(elapsed/msPerMinute) + ' minutes ago';
  }

  else if (elapsed < msPerDay ) {
    return Math.round(elapsed/msPerHour ) + ' hours ago';
  }

  else if (elapsed < msPerMonth) {
    return 'about ' + Math.round(elapsed/msPerDay) + ' days ago';
  }

  else if (elapsed < msPerYear) {
    return 'about ' + Math.round(elapsed/msPerMonth) + ' months ago';
  }

  else {
    return 'about ' + Math.round(elapsed/msPerYear ) + ' years ago';
  }
}

const saveReminder = async (responder, what, when) => {
  // remove some filler words from the start/end of the text
  const trimStartWords = [
    'me',
    'us',
    'to',
    'that',
    'about',
  ];
  const trimEndWords = [
    'on',
    'at',
    'in',
  ];

  const words = _.dropRightWhile(
    _.dropWhile(
      _.split(what, ' '),
      word => _.includes(trimStartWords, word),
    ),
    word => _.includes(trimEndWords, word),
  );

  const reminder = _.trim(_.join(words, ' '));

  if (!reminder) {
    await responder.reply(`Unable to parse reminder, make sure date is at the end`);
    console.error('Unable to determine reminder text!');
    console.error('input: ', what);
    console.error('when: ', when);
    return;
  }

  what = reminder;

  const user = responder.author || responder.user;
  const channel = responder.channel;
  if (!channel) {
    await responder.reply('Unable to work out which channel to remind');
    console.error('remind: no channel on the request');
    return;
  }

  const newReminder = {
    id: nextId,
    who: user.username,
    whoId: user.id,
    created: new Date().getTime(),
    channel: channel.name,
    channelId: channel.id,
    when: when.getTime(),
    whenHuman: when.toJSON(),
    reminder: what,
  };

  reminders.push(newReminder);
  nextId += 1;
  await save(reminders);

  await responder.reply(`Reminder has been stored for <t:${Math.floor(when.getTime() / 1000)}:F>`);
  console.log(`remind: Reminder stored: ${user.username}, ${what}, ${when.toJSON()}`);
};

export const commands = [{
  command: new SlashCommandBuilder()
    .setName('remind')
    .setDescription('Remind the channel about something')
    .addStringOption(option =>
      option.setName('what')
        .setDescription('Text of the reminder')
        .setRequired(true)
    )
    .addStringOption(option =>
      option.setName('when')
        .setDescription('When it should remind, e.g. "6 months", "march 1st", "2 weeks from now"')
        .setRequired(true)
    ),
  execute: async (interaction) => {
    console.log('Received remind interaction');
    const what = interaction.options.getString('what');
    const when = interaction.options.getString('when');

    const now = new Date();
    const chronoOptions = {
      forwardDate: true,
    };

    const parsedWhen = chrono.parseDate(when, now, chronoOptions);

    if (!parsedWhen) {
      await interaction.reply({
        content: `Unable to work out a date from "${when}". Try something like "6 months", "march 1st" or "tomorrow at 9am"`,
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await saveReminder(interaction, what, parsedWhen);
  },
}];

export default async (client) => {
  reminders = await load();
  nextId = _.get(_.maxBy(reminders, 'id'), 'id', 0) + 1;

  console.log(`remind: Loaded ${reminders.length} reminders`);

  // reminders that already had a failure logged, so a stuck one does not flood the logs
  const warned = new Set();

  let checkReminders;
  checkReminders = async () => {
    // a failure here must never stop the loop
    try {
      const now = new Date().getTime();

      const pastDue = _.filter(reminders, r => r.when < now);
      const guild = client.guilds.cache.first();

      if (pastDue.length > 0 && guild?.available) {
        console.log(`remind: ${pastDue.length} reminders are ready for reporting`);

        for (const reminder of pastDue) {
          // find channel (fetching covers channels that are not cached, e.g. archived threads)
          let channel = guild.channels.cache.get(reminder.channelId);
          let channelDeleted = false;
          if (!channel) {
            try {
              channel = await guild.channels.fetch(reminder.channelId);
            } catch (error) {
              channelDeleted = error.code === RESTJSONErrorCodes.UnknownChannel;
            }
          }
          const relativeDate = timeDifference(new Date(), new Date(reminder.created));

          if (!channel && !channelDeleted) {
            // could be a temporary problem: keep the reminder and try again on the next check
            if (!warned.has(reminder.id)) {
              warned.add(reminder.id);
              console.error(`remind: unable to look up channel ${reminder.channelId} for reminder ${reminder.id}`);
            }
            continue;
          }

          if (channel) {
            try {
              await channel.send(
                `<@${reminder.whoId}> wanted the channel to be reminded about "${reminder.reminder}" `
                + `(created ${relativeDate})`
              );
            } catch (error) {
              // leave it in place so it is retried on the next check
              if (!warned.has(reminder.id)) {
                warned.add(reminder.id);
                console.error(`remind: unable to send reminder ${reminder.id}: ${error.message}`);
              }
              continue;
            }
          } else {
            // Discord confirmed the channel was deleted, so the reminder can never be delivered
            console.error(`remind: dropping reminder ${reminder.id}, channel ${reminder.channelId} no longer exists`);
          }
          reminders = _.reject(reminders, { id: reminder.id });
          await save(reminders);
        }
      }
    } catch (error) {
      console.error('remind: error while checking reminders:', error);
    }

    setTimeout(checkReminders, CHECK_INTERVAL);
  };

  client.on(Events.ClientReady, () => {
    checkReminders();
  });

  client.on('messageCreate', async (message) => {
    // ignore bot messages
    if (message.author.bot) {
      return;
    }

    /*

    remind channel [what] [when]

    */

    // keep the original capitalization for the reminder text
    const command = getChurchybotCommand(message, { preserveCase: true });
    if (command.match(/^remind/i)) {
      let matches;
      let what;
      let when;
      if (matches = command.match(/^remind channel (.*)$/i)) {
        const [, input] = matches;

        const now = new Date();
        const chronoOptions = {
          forwardDate: true,
        };

        const parsedDate = chrono.parse(input, now, chronoOptions);
        when = chrono.parseDate(input, now, chronoOptions);

        if (!when) {
          await message.channel.send(`Unable to determine a reminder date`);
          console.error('Unable to determine reminder date!');
          console.error('input: ', input);
          return;
        }

        const text = _.trim(input.substr(0, _.last(parsedDate).index), ' "\'');

        await saveReminder(message, text, when);
      }
    }
  });
}
